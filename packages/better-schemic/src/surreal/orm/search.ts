/* eslint-disable @typescript-eslint/explicit-function-return-type, @typescript-eslint/explicit-module-boundary-types, @typescript-eslint/no-magic-numbers, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unnecessary-type-conversion, no-duplicate-imports, unicorn/no-nested-ternary, write-good-comments/write-good-comments -- Comments record the schema and SurrealSQL contracts where a rewrite would lose meaning. */
/**
 * Hybrid search — BM25 (`search::score` + `@@`), ANN (`<|k,ef|>` + `vector::distance::knn()`)
 * and any custom scorer (`fn::*`, e.g. Jaro-Winkler), fused with `search::rrf` or
 * `search::linear` in ONE round-trip.
 *
 * Every identifier (table, fields, function names) comes from code and is validated; every VALUE
 * (query, embedding, limit, threshold, rrf k) is bound as `$p<n>`. Only the small integer tuning
 * knobs that SurrealDB writes into the query text (`k`, `ef`, `@n@` ref) are inlined AFTER an
 * integer guard.
 */
import { normalizeFnName } from "../fn-name"

import { compileProjection } from "./compiler/projection"
import {
  baseColumn,
  type Binds,
  compileError,
  createBinds,
  isPlainObject,
  isTableMeta,
  renderPath,
} from "./compiler/shared"
import { contextOption } from "./context"
import { decodeRows } from "./decode"
import type { DelegateContext } from "./delegate"
import { execute } from "./execute"
import { sqlPreview } from "./execute"
import { runWithHooks } from "./hooks"
import type { ModelMeta } from "./meta"
import { attachSql, lazyResult, type SqlPreview } from "./results"
import type { AnyTableDef } from "./types/schema"
import type { SearchArgs, SearchResult } from "./types/search"

/** Hard ceiling — keeps a runaway `limit` from turning a search into a table scan. */
export const SEARCH_MAX_LIMIT = 100
/** Default page size when the caller omits `limit`. */
export const SEARCH_DEFAULT_LIMIT = 20
/** RRF's usual constant (the SurrealDB default when the argument is omitted). */
export const SEARCH_RRF_K = 60
/** Default KNN search effort (the value recommended in the SurrealDB docs). */
export const SEARCH_EF = 40
/** Default fuzzy-similarity floor. */
export const SEARCH_MIN_SIMILARITY = 0.7

type Source = {
  readonly alias: string
  readonly expr: string
  readonly limitRef?: string
  readonly predicate: string
}

type CompiledSearch = {
  readonly decode: (rows: readonly unknown[]) => unknown
  readonly statements: readonly { readonly sql: string; readonly vars: Record<string, unknown> }[]
}

/** A positive integer small enough to inline safely into SurrealQL (`k`, `ef`, `@n@` ref). */
function int(value: unknown, name: string, min: number, max: number, operation: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw compileError(
      "ValidationError",
      `search: "${name}" must be an integer between ${min} and ${max} (got ${String(value)}).`,
      { operation },
    )
  }
  return value
}

/** Clamp a caller limit into `1..SEARCH_MAX_LIMIT` (non-integers fall back to the default). */
export function clampSearchLimit(limit: unknown): number {
  if (typeof limit !== "number" || !Number.isInteger(limit)) return SEARCH_DEFAULT_LIMIT
  return Math.min(Math.max(limit, 1), SEARCH_MAX_LIMIT)
}

/** Compile the four statements (`LET` per source + fused `RETURN`) and the row decoder. */
function compileSearch(
  meta: ModelMeta,
  ctx: DelegateContext,
  args: SearchArgs<never, never>,
): CompiledSearch {
  const operation = "search"
  if (!isTableMeta(meta)) {
    throw compileError("UnsupportedCapability", `search: "${meta.name}" is not a table.`, {
      operation,
      table: meta.name,
    })
  }
  if (typeof args.query !== "string" || args.query.trim().length === 0) {
    throw compileError("ValidationError", "search: query must be a non-empty string.", {
      operation,
    })
  }

  const entries = Object.entries(args.sources ?? {})
  if (entries.length === 0) {
    throw compileError(
      "ValidationError",
      'search: pass at least one source, e.g. { bm25: { kind: "bm25", field: "name" } }.',
      { operation },
    )
  }
  if (args.fuse?.method !== "rrf" && args.fuse?.method !== "linear") {
    throw compileError("ValidationError", 'search: fuse.method must be "rrf" or "linear".', {
      operation,
    })
  }
  const limit = clampSearchLimit(args.limit)
  const binds: Binds = createBinds()
  const query = binds.add(args.query)
  const limitRef = binds.add(limit)

  // Reuse the read projection compiler: the same select shape, the same codecs, the same guards.
  const select =
    args.select === undefined
      ? undefined
      : isPlainObject(args.select)
        ? { id: true as const, ...(args.select as Record<string, unknown>) }
        : args.select
  const projection = compileProjection(meta, select, undefined, false, binds, operation)
  const columns = projection.text
  const scoreFields = [...projection.spec.fields]

  const sources = entries.map(([name, source], index): Source => {
    if (!isPlainObject(source)) {
      throw compileError("ValidationError", `search: sources.${name} must be an object.`, {
        field: name,
        operation,
      })
    }
    const kind = source.kind
    if (kind !== "bm25" && kind !== "ann" && kind !== "fuzzy") {
      throw compileError(
        "ValidationError",
        `search: sources.${name}.kind must be "bm25", "ann" or "fuzzy".`,
        { field: name, operation },
      )
    }
    const field = String(source.field ?? "")
    const column = renderPath(baseColumn(field))
    if (!meta.columns.has(baseColumn(field))) {
      throw compileError(
        "ValidationError",
        `search: sources.${name}.field "${field}" is not a column of "${meta.name}".`,
        { field, operation, table: meta.name },
      )
    }
    const alias = /^[A-Za-z_][A-Za-z0-9_]*$/u.test(name) ? name : `source_${index}`
    const scoreName = `${alias}_score`
    scoreFields.push(
      {
        each: false,
        expr: scoreName,
        out: [scoreName],
        source: [scoreName],
      },
      {
        each: false,
        expr: "ft_score",
        out: ["ft_score"],
        source: ["ft_score"],
      },
      {
        each: false,
        expr: "score",
        out: ["score"],
        source: ["score"],
      },
      {
        each: false,
        expr: "distance",
        out: ["distance"],
        source: ["distance"],
      },
    )

    if (kind === "bm25") {
      const ref = int(source.ref ?? 1, `${name}.ref`, 0, 9, operation)
      const limitRefSource = binds.add(clampSearchLimit(source.limit))
      // `@@` with a numbered predicate reference; the score reads the SAME reference.
      return {
        alias,
        expr: `search::score(${ref}) AS ft_score, search::score(${ref}) AS ${scoreName}`,
        predicate: `${column} @${ref}@ ${query}`,
        ...(source.limit === undefined ? {} : { limitRef: limitRefSource }),
      }
    }
    if (kind === "ann") {
      const k = int(source.k ?? limit, `${name}.k`, 1, 100, operation)
      const ef = int(source.ef ?? SEARCH_EF, `${name}.ef`, 1, 1000, operation)
      if (!Array.isArray(args.embedding) || args.embedding.length === 0) {
        throw compileError(
          "ValidationError",
          `search: source "${name}" is an ANN search — pass a non-empty "embedding".`,
          { operation },
        )
      }
      const vector = binds.add(args.embedding)
      return {
        alias,
        expr: `vector::distance::knn() AS distance, vector::distance::knn() AS ${scoreName}`,
        predicate: `${column} <|${k},${ef}|> ${vector}`,
      }
    }
    const fnName = normalizeFnName(String(source.fn ?? ""))
    if (fnName === undefined) {
      throw compileError(
        "ValidationError",
        `search: sources.${name}.fn must be a plain function name (letters/digits/_ or ns::name).`,
        { field: name, operation },
      )
    }
    const threshold = binds.add(source.min ?? SEARCH_MIN_SIMILARITY)
    const limitRefSource = binds.add(clampSearchLimit(source.limit))
    const call = `${fnName}(${column}, ${query})`
    return {
      alias,
      expr: `${call} AS score, ${call} AS ${scoreName}`,
      predicate: `${call} >= ${threshold}`,
      ...(source.limit === undefined ? {} : { limitRef: limitRefSource }),
    }
  })

  const statements = sources.map((source, index) => {
    const extraLimit = source.limitRef ?? limitRef
    const order = source.alias === "" ? "" : ` ORDER BY ${source.alias}_score DESC`
    const sql = `LET $__search_${index} = SELECT ${columns}, ${source.expr} FROM ${renderPath(meta.name)} WHERE ${source.predicate}${order} LIMIT ${extraLimit};`
    return { sql, vars: binds.vars }
  })
  const lists = sources.map((_source, index) => `$__search_${index}`).join(", ")
  const fused =
    args.fuse.method === "rrf"
      ? `search::rrf([${lists}], ${limitRef}, ${binds.add(args.fuse.k ?? SEARCH_RRF_K)})`
      : (() => {
          const weights = args.fuse.weights
          if (!Array.isArray(weights) || weights.length !== sources.length) {
            throw compileError(
              "ValidationError",
              `search: linear fusion needs one weight per source (${sources.length}).`,
              { operation },
            )
          }
          return `search::linear([${lists}], ${binds.add(weights)}, ${limitRef}, ${binds.add(args.fuse.norm)})`
        })()
  statements.push({ sql: `RETURN ${fused};`, vars: binds.vars })

  const fusedField = {
    each: false,
    expr: args.fuse.method === "rrf" ? "rrf_score" : "linear_score",
    out: [args.fuse.method === "rrf" ? "rrf_score" : "linear_score"],
    source: [args.fuse.method === "rrf" ? "rrf_score" : "linear_score"],
  }
  const spec = { ...projection.spec, fields: [...scoreFields, fusedField] }
  return {
    decode: (rows: readonly unknown[]): unknown => {
      const fused = rows.at(-1)
      return decodeRows(Array.isArray(fused) ? fused : [], meta, spec, ctx.index)
    },
    statements,
  }
}

/** The runtime `delegate.search()` — lazy, with `.toSQL()` and the same hooks as every read. */
export function createSearchOperation(meta: ModelMeta, ctx: DelegateContext) {
  return (args: SearchArgs<never, never>): SearchResult<never, never> => {
    const compiled = compileSearch(meta, ctx, args)
    const payload = {
      meta: args.meta,
      operation: "search" as const,
      surql: compiled.statements.at(-1)?.sql,
      table: meta.name,
      vars: ctx.debug ? compiled.statements.at(-1)?.vars : undefined,
      where: args.query,
    }
    const run = (): Promise<unknown> =>
      runWithHooks(ctx.hooks, payload, () =>
        execute(ctx.conn, {
          ...contextOption(ctx, args.context),
          inTransaction: ctx.inTransaction,
          logger: ctx.logger,
          operation: "search",
          statements: compiled.statements,
          table: meta.name,
          ...(ctx.debug ? { debug: true } : {}),
        }).then((out) => compiled.decode(out.rows)),
      )

    const preview = (): SqlPreview =>
      sqlPreview(compiled.statements, {
        ...contextOption(ctx, args.context),
        operation: "search",
        table: meta.name,
      })

    if (ctx.compileOnly) return preview() as unknown as SearchResult<never, never>
    return attachSql(lazyResult(run), preview) as unknown as SearchResult<never, never>
  }
}

/**
 * Declare a reusable search once (sources + fusion) and execute it with fresh values. The
 * returned callable carries its config for introspection; it delegates to
 * `client.<table>.search`, so hooks, plugins and context still apply.
 */
export function defineSearch<TD extends AnyTableDef>(
  def: TD,
  config: Omit<SearchArgs<TD>, "context" | "embedding" | "limit" | "meta" | "query">,
) {
  type Args = SearchArgs<TD> & typeof config
  type Host = { readonly repository: (name: string) => unknown }
  return Object.assign(
    (client: Host, input: Omit<Args, "fuse" | "sources">): SearchResult<TD, Args> => {
      const delegate = client.repository(def.name) as {
        readonly search: (args: unknown) => unknown
      }
      return delegate.search({ ...config, ...input }) as SearchResult<TD, Args>
    },
    { config, table: def.name },
  )
}
