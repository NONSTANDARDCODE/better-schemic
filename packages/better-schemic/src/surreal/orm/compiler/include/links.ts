/* eslint-disable @typescript-eslint/no-unnecessary-condition -- Comments record the schema and SurrealSQL contracts where a rewrite would lose meaning. */
/**
 * The LINK branch of the include compiler: `true`/`{ "*": true }` -> FETCH, a projection -> flat
 * columns remounted client-side (`author.id AS author_id`), `{ include }` -> a nested FETCH path.
 */
import { compileProjection, type ProjectionSpec } from "../projection"
import { compileError, describeValue, isPlainObject, isTableMeta } from "../shared"

import { compileLinkSelect } from "./projection"
import type { CompileCtx, IncludeSpec } from "./specs"

/** `{ '*': true }` alone — to `true` (FETCH). */
function onlyStar(entry: Record<string, unknown>): boolean {
  const keys = Object.keys(entry).filter((k) => entry[k] !== undefined)
  return keys.length === 1 && keys[0] === "*" && entry["*"] === true
}

/** Compile one link include (`true`, `{ select }`, `{ include }`). */
export function compileLink(
  key: string,
  link: {
    readonly cardinality: "many" | "one"
    readonly targets?: readonly string[]
  },
  entry: unknown,
  ctx: CompileCtx,
): void {
  const { operation } = ctx
  const list = link.cardinality === "many"
  const targets = link.targets ? [...link.targets] : []
  const isFetch =
    entry === true ||
    (isPlainObject(entry) &&
      (onlyStar(entry) || (isPlainObject(entry.select) && onlyStar(entry.select))))
  if (isFetch) {
    ctx.passthrough.push(key)
    ctx.fetch.push(key)
    ctx.specs.push({ key, kind: "link-fetch", list, nested: [], targets })
    return
  }
  if (!isPlainObject(entry)) {
    throw compileError(
      "ValidationError",
      `${operation}: include."${key}" must be true, { select } or { include }, got ${describeValue(entry)}.`,
      { field: key, operation },
    )
  }

  const select = entry.select
  const nested = entry.include
  const unknownKey = Object.keys(entry).find((k) => k !== "select" && k !== "include")
  if (unknownKey) {
    throw compileError(
      "ValidationError",
      `${operation}: include."${key}" has unknown option "${unknownKey}" — a link include accepts "select" and "include".`,
      { field: key, operation },
    )
  }
  if (nested !== undefined) {
    // `{ select, include }`: FETCH the whole link (so nested paths resolve) and project the
    // fetched record at decode time. Both options now compose instead of fighting for one SQL shape.
    compileNestedLink(key, { list, targets }, nested, ctx, select)
    return
  }

  const { leaves, parts } = compileLinkSelect(key, select, ctx, !list)

  parts.forEach((part) => {
    ctx.parts.push(part.sql)
    ctx.claimFlat(part.flatKey)
  })
  ctx.specs.push({
    key,
    kind: "link-projection",
    leaves,
    list,
    targets,
  })
}

/** `include: { author: { include: { profile: true } } }` — a nested FETCH path. */
function compileNestedLink(
  key: string,
  link: { readonly list: boolean; readonly targets: readonly string[] },
  nested: unknown,
  ctx: CompileCtx,
  select?: unknown,
): void {
  const { index, operation } = ctx
  if (link.targets.length !== 1) {
    throw compileError(
      "ValidationError",
      `${operation}: include."${key}.include" needs a single target table (got ${link.targets.length > 0 ? link.targets.length : "any"}) — fetch the union link and query it separately.`,
      { field: key, operation },
    )
  }
  if (!isPlainObject(nested)) {
    throw compileError(
      "ValidationError",
      `${operation}: include."${key}.include" must be an object, got ${describeValue(nested)}.`,
      { field: key, operation },
    )
  }
  const target = index.byName.get(link.targets[0])
  if (!target || !isTableMeta(target)) {
    throw compileError(
      "ValidationError",
      `${operation}: include."${key}.include" targets "${link.targets[0]}", which is not a typed table of this schema.`,
      { field: key, operation },
    )
  }
  const linksOnly: IncludeSpec[] = []
  const projection =
    select === undefined
      ? undefined
      : compileProjection(target, select, undefined, false, ctx.binds, operation).spec

  Object.entries(nested).forEach(([nestedKey, nestedEntry]) => {
    if (nestedEntry === undefined || nestedEntry === false) return

    const nestedLink = target.links.get(nestedKey)
    if (!nestedLink) {
      throw compileError(
        "ValidationError",
        `${operation}: include."${key}.include"."${nestedKey}" is not a link of "${target.name}" — only link nesting is supported (no edges inside a FETCH).`,
        { field: nestedKey, operation },
      )
    }
    const nestedOptions = isPlainObject(nestedEntry) ? nestedEntry : undefined
    if (nestedEntry !== true && nestedOptions === undefined && !onlyStar(nestedOptions ?? {})) {
      throw compileError(
        "ValidationError",
        `${operation}: include."${key}.include"."${nestedKey}" must be true, { "*": true } or { select }.`,
        { field: nestedKey, operation },
      )
    }
    let nestedProjection: ProjectionSpec | undefined
    if (nestedOptions?.select !== undefined) {
      const nestedTargets = nestedLink.targets ?? []
      if (nestedTargets.length !== 1) {
        throw compileError(
          "ValidationError",
          `${operation}: include."${key}.include"."${nestedKey}".select needs a single target table.`,
          { field: nestedKey, operation },
        )
      }
      const nestedTarget = ctx.index.byName.get(nestedTargets[0])
      if (nestedTarget && isTableMeta(nestedTarget)) {
        nestedProjection = compileProjection(
          nestedTarget,
          nestedOptions.select,
          undefined,
          false,
          ctx.binds,
          operation,
        ).spec
      }
    }
    ctx.fetch.push(`${key}.${nestedKey}`)
    linksOnly.push({
      key: nestedKey,
      kind: "link-fetch",
      list: nestedLink.cardinality === "many",
      nested: [],
      ...(nestedProjection === undefined ? {} : { projection: nestedProjection }),
      targets: nestedLink.targets ? [...nestedLink.targets] : [],
    })
  })
  if (linksOnly.length === 0) {
    throw compileError(
      "ValidationError",
      `${operation}: include."${key}.include" is empty — pass at least one nested link (or use include."${key}": true).`,
      { field: key, operation },
    )
  }
  ctx.passthrough.push(key)
  ctx.specs.push({
    key,
    kind: "link-fetch",
    list: link.list,
    nested: linksOnly,
    ...(projection === undefined ? {} : { projection }),
    targets: [...link.targets],
  })
}
