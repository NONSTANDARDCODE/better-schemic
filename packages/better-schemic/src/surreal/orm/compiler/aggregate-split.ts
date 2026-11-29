/* eslint-disable write-good-comments/write-good-comments -- Comments record the SPLIT/WHERE ordering constraint. */
/**
 * `combine({ split })` — the UNWIND-then-GROUP lowering.
 *
 * SurrealDB evaluates `SPLIT` BEFORE `GROUP` inside one SELECT, so `SELECT … SPLIT f GROUP ALL` is a
 * parse error (live-verified on 3.3.4: mutually exclusive / `Missing split idiom`). The split's
 *  pushed into an inner subquery and the grouping happens over ITS rows:
 *
 * ```surql
 * SELECT name, math::sum(_split_quantity) AS qty
 * FROM (SELECT name, products AS _split_products, products[*].quantity AS _split_quantity
 *       FROM customer SPLIT products)
 * GROUP BY name
 * ```
 *
 * Two live-verified facts shape it: the inner SELECT must carry the split field as its own idiom
 * (aliased or not — `projection.ts` injects it), and `SELECT *` does NOT expose the element's
 * fields, so the inner projection has to be explicit.
 *
 * The `select` ENTRY dispatch is NOT here: it's the same loop the plain combine runs
 * ({@link compileAggregateSelect}), parameterized by the resolver below.  what is genuinely
 * different about a split lives in this file.
 */
import { escapeIdentSafe as escapeIdent } from "../../ident"
import type { ModelMeta, SchemaIndex } from "../meta"

import { type AggregateArgs, applyHaving, type CompiledAggregate } from "./aggregate"
import {
  aggregateTail,
  assertAggregateShape,
  assertGroupKeysProjected,
  type ColumnResolver,
  compileAggregateSelect,
} from "./aggregate-entries"
import { assertAggregateOperand } from "./aggregate-operand"
import { SPLIT_ALIAS_PREFIX } from "./reserved"
import { type Binds, compileError, isTableMeta, pathSegments, renderPath } from "./shared"
import { compileWhere, mergeScope } from "./where"

/** The reserved column a path flatts it into (`lines[*].qty` -> `_split_lines_qty`). */
function reservedColumn(path: string): string {
  return `${SPLIT_ALIAS_PREFIX}${pathSegments(path).join("_")}`
}

/**
 * The split resolver. A group key keeps its call-site name (so the outer `GROUP BY` and the decode
 * agree); anything else flatts it under a reserved column the inner query projects. Leaves inherit
 * the split field's prefix, so `lines[*].qty` decodes with the LINE's codec, not the array's. The
 * guard runs with `throughSplit`, because an operand naming the split ELEMENT lives in another table
 * that this meta cannot describe.
 */
function splitResolver(meta: ModelMeta, split: string, groupBy: readonly string[]): ColumnResolver {
  const inners: string[] = []
  return {
    // A fragment must read the split ROW (the element plus whatever the parent projected), so it's
    // evaluated in the subquery and the outer select renames its column — the rows a
    // `findMany({ split })` would return.
    fragment: (expr: string, key: string): string => {
      const alias = `${SPLIT_ALIAS_PREFIX}expr_${key}`
      inners.push(`${expr} AS ${escapeIdent(alias)}`)
      return `${escapeIdent(alias)} AS ${escapeIdent(key)}`
    },
    guard: (key: string, op: string, operand: string, operation: string): void => {
      assertAggregateOperand(meta, key, op, operand, operation, {
        throughSplit: true,
      })
    },
    inner: (path, out) =>
      groupBy.includes(out)
        ? `${renderPath(path)} AS ${escapeIdent(out)}`
        : `${renderPath(path)} AS ${escapeIdent(reservedColumn(path))}`,
    inners,
    // A group key names it by its OUTPUT KEY (`groupBy: ["customerName"]`), so it keeps that name;
    // everything else flatts it under the reserved column the inner query projects.
    of: (_path, out) =>
      groupBy.includes(out) ? escapeIdent(out) : escapeIdent(reservedColumn(_path)),
    prefix: () => pathSegments(split),
  }
}

/** Build the resolver — a thin seam so `meta` stays a parameter of `compileSplitAggregate`. */
export function compileSplitAggregate(
  meta: ModelMeta,
  args: AggregateArgs,
  binds: Binds,
  operation: string,
  options: { readonly index?: SchemaIndex },
): CompiledAggregate {
  const split = args.split as string
  const groupBy = assertAggregateShape(args, operation)

  const columns = splitResolver(meta, split, groupBy)
  const { fields, hasExpression, parts, projectedKeys } = compileAggregateSelect(
    meta,
    args.select as Record<string, unknown>,
    binds,
    operation,
    columns,
  )
  const { inners } = columns
  if (parts.length === 0) {
    throw compileError(
      "ValidationError",
      `${operation}: select is empty — project at least one aggregator or group key.`,
      { operation },
    )
  }
  assertGroupKeysProjected(groupBy, projectedKeys, hasExpression, operation)

  // The inner query projects the split field itself first (the server needs the split idiom in the
  // selection), then every operand path the outer grouping reads. A `surql` operand that reads the
  // split ROW must qualify its paths (`products.qty`) and the split field must be selected UNALIASED
  // — live-verified on 4.0.1: aliasing it makes SurrealDB report "Missing split idiom".
  const hasFragmentOperand = columns.inners.some((inner) =>
    inner.includes(`${SPLIT_ALIAS_PREFIX}expr_`),
  )
  const splitProjection = hasFragmentOperand
    ? renderPath(split)
    : `${renderPath(split)} AS ${escapeIdent(reservedColumn(split))}`
  const statement: string[] = [
    `SELECT ${parts.join(", ")}`,
    `FROM (SELECT ${[splitProjection, ...inners].join(", ")} FROM ${escapeIdent(meta.name)}`,
  ]
  const where = compileWhere(mergeScope(args.where, args.scope), binds, {
    ...(isTableMeta(meta) ? { meta } : {}),
    index: options.index,
    operation,
  })
  if (where) statement.push(`WHERE ${where}`)

  statement.push(`SPLIT ${renderPath(split)})`, ...aggregateTail(args, groupBy, binds, operation))

  // `splitWhere` filters the ELEMENT rows: SurrealDB applies WHERE before SPLIT in one statement,
  // so the split subquery is wrapped in a second `SELECT * FROM (…) WHERE …`.
  let sql = statement.join(" ")
  if (args.splitWhere !== undefined) {
    const predicate = compileWhere(args.splitWhere, binds, { operation })
    if (predicate !== undefined) sql = `SELECT * FROM (${sql}) WHERE ${predicate}`
  }

  return {
    projection: { fields, includes: [], omit: [], star: false, value: false },
    sql: applyHaving(sql, args.having, binds, operation),
  }
}
