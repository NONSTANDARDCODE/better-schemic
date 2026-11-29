/* eslint-disable write-good-comments/write-good-comments, @typescript-eslint/consistent-type-imports, @typescript-eslint/no-unused-vars, @typescript-eslint/explicit-function-return-type, unicorn/no-useless-undefined, @typescript-eslint/no-magic-numbers -- Callback normalization compiles at call time; comments record SurrealSQL clause-order constraints and the depth guard is a literal. */
/**
 * The read-clause compiler — `orderBy`/`limit`/`start`/`range`/`split`/`groupBy`/`groupAll`/`with`/
 * `timeout`/`version` -> one `SELECT` statement, with the projection coming from
 * `./projection` (SQL text + decode spec in one pass).
 *
 * Clause ORDER is not cosmetic: it's live-verified (`docs/orm-syntax-map.md` §3) that `WITH` sits
 * before `WHERE`, `SPLIT` after it, `VERSION` before `TIMEOUT`, and that parenthesized expressions
 * are a parse error in `ORDER BY`. The compiler emits the one accepted order.
 */
import { BoundQuery } from "surrealdb"

import { escapeIdentSafe as escapeIdent } from "../../ident"
import { FRAGMENT, fragOf, type RefState, refState } from "../../pure"
import { type Expr, isExpr, lowerExpr, mkRef } from "../../surql/predicate"
import { type GraphBuilderApi, graphFragment } from "../graph"
import type { ModelMeta, SchemaIndex } from "../meta"

import { compileIncludes } from "./include"
import {
  compileProjection,
  omittedPaths,
  projectedInPlace,
  type ProjectionAlias,
  projectionForm,
  type ProjectionSpec,
} from "./projection"
import { SPLIT_ALIAS_PREFIX } from "./reserved"
import {
  type Binds,
  compileError,
  compileWithClause,
  datetimeLiteral,
  describeValue,
  durationLiteral,
  isPlainObject,
  isTableMeta,
  nonNegativeInt,
  pathList,
  pathSegments,
  rangeTarget,
  rejectRemovedArgs,
  renderBareFragment,
  renderPath,
} from "./shared"
import { compileWhere, mergeScope } from "./where"

/** A row proxy for callback args — every field read becomes a `FieldRef`, not a runtime value. */
function rowRefProxy(
  meta: ModelMeta,
  ctx: import("../delegate").DelegateContext,
  binds: import("./shared").Binds,
  operation: string,
  path = "",
): unknown {
  return new Proxy(
    {},
    {
      get(_target, key) {
        if (typeof key !== "string" || key === "then") return undefined
        if (key === "graph" && path === "") {
          return (fn: (g: GraphBuilderApi) => unknown): unknown =>
            graphFragment(
              meta,
              ctx,
              mkRef({ kind: "other", root: { col: "id" } }),
              fn,
              binds,
              operation,
            )
        }
        return mkRef({ kind: "other", root: { col: path ? `${path}.${key}` : key } })
      },
    },
  )
}

/** Recursively replace `FieldRef`s in a callback's projection with fragments (compile time only). */
function convertSelectCallback(value: unknown, depth = 0): unknown {
  if (depth > 8) throw new Error("select callback: nesting too deep")

  const fragment = fragOf(value)
  // A plain or derived FieldRef is better left intact: `refState` renders it BARE, while a
  // BoundQuery would be parenthesised by `renderValue` (`(id) AS id` instead of `id`).
  if (fragment !== undefined) return value // keep refs/fragments intact; compileEntry lowers them bare
  if (Array.isArray(value)) return value.map((item) => convertSelectCallback(item, depth + 1))
  if (!isPlainObject(value)) return value
  const out: Record<string, unknown> = {}
  Object.entries(value).forEach(([key, entry]) => {
    if (entry !== undefined) out[key] = convertSelectCallback(entry, depth + 1)
  })
  return out
}

/**
 * Invoke a clause callback ONCE, at compile time, and normalize its result into the same IR the
 * object form uses. This keeps `.toSQL()` deterministic and avoids any closure on the result.
 */
function normalizeCallbacks(
  meta: ModelMeta,
  ctx: import("../delegate").DelegateContext,
  args: ReadArgs,
  binds: import("./shared").Binds,
  operation: string,
): void {
  const row = (): unknown => rowRefProxy(meta, ctx, binds, operation)
  /** Lower an `Expr` with the query's OWN bind map, then wrap it as a BARE fragment (no parens). */
  const lower = (expr: Expr): unknown => {
    const vars: Record<string, unknown> = {}
    let text = lowerExpr(expr, { vars })
    Object.entries(vars).forEach(([name, value]) => {
      text = text.replaceAll(`$${name}`, binds.add(value))
    })
    // `fragOf` is spliced bare; a BoundQuery is parenthesised by `renderValue`.
    return { [FRAGMENT]: () => new BoundQuery(text, {}) }
  }
  if (typeof args.select === "function")
    args.select = convertSelectCallback((args.select as (row: unknown) => unknown)(row()))

  if (typeof args.where === "function") {
    const result = (args.where as (row: unknown) => unknown)(row())
    args.where = isExpr(result) ? lower(result) : (fragOf(result) ?? result)
  }
  if (typeof args.orderBy === "function") {
    const result = (args.orderBy as (row: unknown) => unknown)(row())
    args.orderBy = isExpr(result)
      ? lower(result)
      : (fragOf(result) ?? convertSelectCallback(result))
  }
}

/** The compiled form of one read. */
export type CompiledRead = {
  /** FETCH paths from `include` (emitted as the LAST clause). */
  readonly fetch: readonly string[]
  /** `FROM ` — the result is a single object (or a miss). */
  readonly only: boolean
  readonly projection: ProjectionSpec
  readonly sql: string
}

/** The runtime read args the compiler validates (types live in `../types/select`). */
export type ReadArgs = {
  /** Return the `EXPLAIN` plan instead of executing. */
  explain?: unknown
  groupAll?: unknown
  groupBy?: unknown
  /** Relation hydration (links/edges/`_count`) — M3. */
  include?: unknown
  limit?: unknown
  meta?: Record<string, unknown>
  omit?: unknown
  only?: unknown
  orderBy?: unknown
  /** Removed/renamed args — rejected with a teaching error. */
  parallel?: unknown
  range?: unknown
  /** Plugin scope (see `Operation.scope`) — AND-combined into the compiled `where`. */
  scope?: unknown
  select?: unknown
  skip?: unknown
  split?: unknown
  start?: unknown
  take?: unknown
  timeout?: unknown
  value?: unknown
  version?: unknown
  where?: unknown
  with?: unknown
}

/** Compiler overrides for the operations that wrap a read (findUnique targets a record). */
export type CompileReadOptions = {
  /** Aliases the read appends to the projection (keyset cursor columns; decoded as leaves). */
  readonly aliases?: readonly ProjectionAlias[]
  /** The schema index — required to resolve `include` relations. */
  readonly index?: SchemaIndex
  /** Replace the `FROM` target (e.g. `user:aeon`). */
  readonly target?: string
}

/** Compile a read into its statement + decode spec (binds accumulate into `binds`). */
export function compileRead(
  meta: ModelMeta,
  args: ReadArgs,
  binds: Binds,
  operation = "findMany",
  options: CompileReadOptions = {},
): CompiledRead {
  rejectRemovedArgs(args, operation)
  normalizeCallbacks(
    meta,
    {
      conn: undefined as never,
      debug: false,
      index: options.index,
      operation,
    } as import("../delegate").DelegateContext,
    args,
    binds,
    operation,
  )

  const only = args.only === true
  const value = args.value === true
  const splitPath = typeof args.split === "string" ? pathSegments(args.split) : undefined

  if (args.include !== undefined) {
    if (value) {
      throw compileError(
        "ClauseNotSupported",
        `${operation}: "include" and "value" are mutually exclusive — a VALUE projection has no row to hydrate.`,
        { operation },
      )
    }
    if (args.split !== undefined || args.groupBy !== undefined || args.groupAll !== undefined) {
      throw compileError(
        "ClauseNotSupported",
        `${operation}: "include" cannot be combined with split/groupBy/groupAll — hydrate after the grouped query.`,
        { operation },
      )
    }
  }
  const compiled = compileIncludes({
    binds,
    include: args.include,
    index: options.index,
    meta,
    operation,
  })

  const selection = selectedTopLevelKeys(args.select)

  compiled.keys.forEach((key) => {
    if (!selection.keys.has(key)) return

    const includeSpec = compiled.specs.find((entry) => entry.key === key)
    if (includeSpec?.kind !== "link-fetch") {
      throw compileError(
        "ValidationError",
        `${operation}: "${key}" is both explicitly selected and included — drop one (include."${key}" remounts it).`,
        { field: key, operation },
      )
    }
  })

  const extraParts = [...compiled.parts]
  if (!selection.star) {
    compiled.passthrough.forEach((link) => {
      if (!selection.keys.has(link)) extraParts.unshift(renderPath(link))
    })
  }

  // SPLIT is an idiom the SERVER requires in the selection ("Missing split idiom … in statement
  // selection" — live-verified: rejecting `SELECT name FROM t SPLIT products` even though the rows
  // are right). An ALIAS satisfies it (live-verified, including on a nested split path), so a read
  // that splits a field it did not select gets a reserved `_split_<n>` column the decoder drops —
  // `findMany({ select: { name: "products[*].product.name" }, split: "products" })` then works
  // without the caller hand-projecting `products` into every `select`.
  const splitAlias = splitIdiomAlias(meta, args, splitPath, options.aliases)

  const { spec: baseSpec, text: projectionText } = compileProjection(
    meta,
    args.select,
    args.omit,
    value,
    binds,
    operation,
    splitPath,
    {
      aliases: [
        ...(options.aliases ?? []),
        ...(splitAlias ? [{ alias: splitAlias, path: args.split as string }] : []),
      ],
      parts: extraParts,
      passthrough: compiled.passthrough,
    },
  )
  const spec: ProjectionSpec = {
    ...baseSpec,
    ...(splitAlias ? { hidden: [splitAlias] } : {}),
    includes: compiled.specs,
  }

  const groupBy = pathList(args.groupBy, "groupBy")
  const groupAll = args.groupAll === true
  if (args.split !== undefined && (groupBy.length > 0 || groupAll)) {
    throw compileError(
      "ClauseNotSupported",
      `${operation}: SPLIT and GROUP BY/ALL are mutually exclusive in SurrealQL — group the unsplit rows, or split in a second query.`,
      { operation },
    )
  }
  if (groupBy.length > 0 && groupAll) {
    throw compileError(
      "ClauseNotSupported",
      `${operation}: pass "groupBy" OR "groupAll", not both.`,
      { operation },
    )
  }
  if ((groupBy.length > 0 || groupAll) && args.select === undefined && !value) {
    throw compileError(
      "ValidationError",
      `${operation}: GROUP BY/ALL needs an explicit "select" (or "value") — a grouped row has no full-table shape. Use aggregate() for counts/sums.`,
      { operation },
    )
  }

  const parts: string[] = [
    `SELECT ${value ? "VALUE " : ""}${projectionText}`,
    `FROM ${options.target ?? compileTarget(meta, args.range, only, operation)}`,
  ]

  if (args.with !== undefined) parts.push(compileWithClause(args.with, operation))

  const where = compileWhere(mergeScope(args.where, args.scope), binds, {
    ...(isTableMeta(meta) ? { meta } : {}),
    ...(options.index ? { index: options.index } : {}),
    operation,
  })
  if (where) parts.push(`WHERE ${where}`)

  if (args.split !== undefined) parts.push(`SPLIT ${compileSplit(args.split, binds, operation)}`)

  if (groupAll) parts.push("GROUP ALL")
  else if (groupBy.length > 0)
    parts.push(`GROUP BY ${groupBy.map((path) => renderPath(path)).join(", ")}`)

  if (args.orderBy !== undefined) parts.push(compileOrderBy(args.orderBy, binds, operation))

  if (args.limit !== undefined)
    parts.push(`LIMIT ${binds.add(nonNegativeInt(args.limit, "limit", operation))}`)

  if (args.start !== undefined)
    parts.push(`START ${binds.add(nonNegativeInt(args.start, "start", operation))}`)

  if (args.version !== undefined) parts.push(`VERSION ${datetimeLiteral(args.version, operation)}`)

  if (args.timeout !== undefined) parts.push(`TIMEOUT ${durationLiteral(args.timeout, operation)}`)

  if (compiled.fetch.length > 0) parts.push(`FETCH ${compiled.fetch.map(renderPath).join(", ")}`)

  return {
    fetch: compiled.fetch,
    only,
    projection: spec,
    sql: parts.join(" "),
  }
}

/** The top-level output keys an explicit `select` covers (`star` = no projection). */
function selectedTopLevelKeys(select: unknown): {
  readonly keys: ReadonlySet<string>
  readonly star: boolean
} {
  if (select === undefined || select === null) return { keys: new Set(), star: true }

  if (Array.isArray(select)) {
    const keys = new Set<string>()

    select.forEach((key) => {
      if (typeof key === "string") keys.add(pathSegments(key)[0])
    })

    return { keys, star: false }
  }
  if (isPlainObject(select)) {
    const keys = new Set<string>()
    let star = false

    Object.keys(select).forEach((key) => {
      if (select[key] === undefined || select[key] === false) return

      if (key === "*") {
        star = true
        return
      }
      keys.add(pathSegments(key)[0])
    })
    return { keys, star }
  }
  return { keys: new Set(), star: false }
}

// --- target / clauses ----------------------------------------------------------------------------

/** `FROM <table>` / `FROM <table>` / `FROM <table>:<start>..<end>`. */
function compileTarget(meta: ModelMeta, range: unknown, only: boolean, operation: string): string {
  const table = escapeIdent(meta.name)
  if (range === undefined) return only ? `ONLY ${table}` : table

  if (only) {
    throw compileError(
      "ClauseNotSupported",
      `${operation}: "only" and "range" are mutually exclusive — a range can yield many records.`,
      { operation },
    )
  }
  return rangeTarget(meta, range, operation)
}

/** `SPLIT field` / `SPLIT <fragment>`. */
function compileSplit(split: unknown, binds: Binds, operation: string): string {
  if (typeof split === "string") return renderPath(split)

  const bare = renderBareFragment(split, binds)
  if (bare !== undefined) return bare

  throw compileError(
    "ValidationError",
    `${operation}: split must be a field path or a fragment, got ${describeValue(split)}.`,
    { operation },
  )
}

/** Guard against accidentally recursive nested `orderBy` maps. */
const MAX_ORDER_DEPTH = 8

/** `ORDER BY a ASC, b DESC` (fragments splice bare — parens are a parse error there). */
export function compileOrderBy(orderBy: unknown, binds: Binds, operation: string): string {
  const entries = Array.isArray(orderBy) ? orderBy : [orderBy]
  if (entries.length === 0) {
    throw compileError(
      "ValidationError",
      `${operation}: orderBy is empty — pass at least one field or expression.`,
      { operation },
    )
  }
  const parts: string[] = []
  const empty = (): never => {
    throw compileError(
      "ValidationError",
      `${operation}: orderBy is empty — pass at least one field or expression.`,
      { operation },
    )
  }

  /** Flatten a nested direction map (`{ name: { last: "asc" } }`) into `name.last ASC`. */
  const addFields = (fields: Record<string, unknown>, prefix: string, depth: number): void => {
    if (depth > MAX_ORDER_DEPTH) {
      throw compileError(
        "ValidationError",
        `${operation}: orderBy is nested too deep (max ${MAX_ORDER_DEPTH} levels).`,
        { operation },
      )
    }
    Object.entries(fields).forEach(([key, direction]) => {
      if (direction === undefined) return
      const path = prefix ? `${prefix}.${key}` : key

      if (isPlainObject(direction)) {
        if (Object.keys(direction).length > 0) addFields(direction, path, depth + 1)
        return
      }
      if (typeof direction === "string") {
        const upper = direction.toUpperCase()
        if (upper !== "ASC" && upper !== "DESC") {
          throw compileError(
            "ValidationError",
            `${operation}: orderBy direction must be "asc" or "desc", got "${direction}".`,
            { operation },
          )
        }
        parts.push(`${renderPath(path)} ${upper}`)
        return
      }
      const expr = renderBareFragment(direction, binds)
      if (expr !== undefined) {
        parts.push(expr)
        return
      }
      throw compileError(
        "ValidationError",
        `${operation}: orderBy entry "${path}" must be "asc" | "desc", a nested map, or a fragment (got ${describeValue(direction)}).`,
        { operation },
      )
    })
  }

  entries.forEach((entry) => {
    if (entry === undefined) return
    const bare = renderBareFragment(entry, binds)
    if (bare !== undefined) {
      parts.push(bare)
      return
    }
    if (!isPlainObject(entry)) {
      throw compileError(
        "ValidationError",
        `${operation}: orderBy entries must be { field: "asc" | "desc" } or a fragment, got ${describeValue(entry)}.`,
        { operation },
      )
    }
    addFields(entry, "", 0)
  })
  if (parts.length === 0) empty()
  return `ORDER BY ${parts.join(", ")}`
}

// --- literals & small helpers --------------------------------------------------------------------

// --- split idiom ---------------------------------------------------------------------------------

/**
 * The reserved alias a read must append so the server accepts its `SPLIT` clause.
 *
 * SurrealDB rejects `SELECT name FROM t SPLIT products` with `Missing split idiom "products" in
 * statement selection` — the split field must appear in the selection, even though the split row is
 * already the element. Live-verified on 3.3.4: projecting it under an ALIAS (`products AS
 * _split_products`) satisfies the idiom  as well, so the compiler appends that column and the
 * decoder drops it — the caller's `select` never has to hand-project the split field.
 *
 * `undefined` when nothing must appends it: no split, a split that IS already returned in place, a
 * fragment split (the server can't require an idiom for an expression) or a name collision (a real
 * field nams it `_split_products` — the caller's own column wins, and the server will say so if it
 * is not enough).
 */
function splitIdiomAlias(
  meta: ModelMeta,
  args: ReadArgs,
  splitPath: readonly string[] | undefined,
  aliases: readonly ProjectionAlias[] | undefined,
): string | undefined {
  if (splitPath === undefined) return undefined

  const split = args.split as string
  // A `*` (with nothing omitted over the split path) or an explicit entry already returns it.
  const form = projectionForm(args.select)
  if (form && projectedInPlace(form, omittedPaths(args.omit), split)) return undefined

  const alias = `${SPLIT_ALIAS_PREFIX}${splitPath[0]}`
  // Reserved name already spoken for — by a caller-supplied column (the cursor keyset aliases) or by
  // a REAL field that happens to nams it like the reservation. Injecting a second copy would either
  // duplicate a column or shadow a field the caller owns.
  if ((aliases ?? []).some((entry) => entry.alias === alias)) return undefined

  if (isTableMeta(meta)) {
    const shape = (meta.def.object as { shape?: Record<string, unknown> }).shape
    if (alias in (shape ?? {})) return undefined
  }
  return alias
}
