/* eslint-disable write-good-comments/write-good-comments -- Comments record the SPLIT/WHERE ordering constraint. */
/**
 * `combine({ split })` — the UNWIND-then-GROUP lowering.
 *
 * SurrealDB evaluates `SPLIT` BEFORE `GROUP` inside one SELECT, so `SELECT … SPLIT f GROUP ALL` is a
 * parse error (live-verified on 3.3.4; still true on 4.0.1/4.1.0). The split runs in an INNER
 * subquery and the grouping happens over ITS rows. Since 4.0 there is a second constraint: inside
 * the SPLIT statement `products.quantity` resolves against the SOURCE ARRAY (`[2]`, not `2`), so
 * `sellingPriceAtOrder * quantity` fails with array * array. The element is therefore flattened
 * in a MIDDLE subquery BEFORE any operand or fragment is projected:
 *
 * ```surql
 * SELECT productId, math::sum(quantity) AS qty, math::sum(revenue) AS rev
 * FROM (
 *   SELECT product AS productId, quantity, sellingPriceAtOrder * quantity AS revenue
 *   FROM (SELECT name, products FROM ord SPLIT products)
 * )
 * GROUP BY productId
 * ```
 *
 * Same shape on 3.3.4 and 4.x: in the middle query `products` is already ONE element, so every
 * path reads a scalar; parent columns (`name`) are carried through the inner query for group keys.
 * The split field itself MUST stay unaliased in that inner query — aliasing it makes SurrealDB
 * report `Missing split idiom` (live-verified on 4.0.1 and 3.3.4).
 *
 * The `select` ENTRY dispatch is NOT here: it's the same loop the plain combine runs
 * ({@link compileAggregateSelect}), parameterized by the resolver below. What is genuinely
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

/** The reserved column a path flattens it into (`lines[*].qty` -> `_split_lines_qty`). */
function reservedColumn(path: string): string {
  return `${SPLIT_ALIAS_PREFIX}${pathSegments(path).join("_")}`
}

/**
 * Rebase an operand path onto the split ELEMENT. `products[*].quantity` and `products.quantity`
 * both become `quantity` in the middle query, where the input row IS one element. A path that does
 * not start at the split field belongs to the PARENT row and is returned unchanged (so it stays
 * available through the inner query). `""` means the element itself (`products[*]`).
 */
function relativeToSplit(path: string, split: string): string | undefined {
  if (path === split || path === `${split}[*]`) return ""
  if (path.startsWith(`${split}.`)) return path.slice(split.length + ".".length)
  if (path.startsWith(`${split}[*].`)) return path.slice(split.length + "[*].".length)
  return undefined
}

/** The alias a PARENT column gets in the SPLIT subquery (the middle query reads it from there). */
function parentColumn(path: string): string {
  return `${SPLIT_ALIAS_PREFIX}parent_${pathSegments(path).join("_")}`
}

/** The source a middle-query projection reads: a parent alias or a qualified element path. */
function middleSource(path: string, split: string, relative: string | undefined): string {
  if (relative === undefined) return escapeIdent(parentColumn(path))
  if (relative === "") return renderPath(split)
  return `${renderPath(split)}.${renderPath(relative)}`
}

/** Drop duplicate projection items without changing their order. */
function unique(items: readonly string[]): string[] {
  return [...new Set(items)]
}

/**
 * The split resolver:
 * - `inner` projects PARENT columns into the SPLIT subquery (the split field is added unaliased by
 *   {@link compileSplitAggregate}); element paths need no inner projection;
 * - `middle` projects every operand/group key as a SCALAR under its output key, so the outer
 *   aggregator/group-by reads a plain column instead of re-resolving the array;
 * - `fragment` also projects into the middle query — that is the only place a multi-field
 *   expression over the element (`products.price * products.quantity`) evaluates to a number;
 * - decode leaves inherit the split field's prefix, so `products[*].price` decodes with the
 *   ELEMENT's codec, not the array's. The guard runs with `throughSplit`, because an operand
 *   naming the split ELEMENT lives in another table that this meta cannot describe.
 */
function splitResolver(meta: ModelMeta, split: string, groupBy: readonly string[]): ColumnResolver {
  const inners: string[] = []
  const middles: string[] = []
  return {
    fragment: (expr: string, key: string): string => {
      const alias = `${SPLIT_ALIAS_PREFIX}expr_${key}`
      middles.push(`${expr} AS ${escapeIdent(alias)}`)
      return `${escapeIdent(alias)} AS ${escapeIdent(key)}`
    },
    guard: (key: string, op: string, operand: string, operation: string): void => {
      assertAggregateOperand(meta, key, op, operand, operation, { throughSplit: true })
    },
    inner: (path) =>
      relativeToSplit(path, split) === undefined
        ? `${renderPath(path)} AS ${escapeIdent(parentColumn(path))}`
        : undefined,
    inners,
    middle: (path, out): string => {
      const relative = relativeToSplit(path, split)
      // The split field stays in the MIDDLE row as `products`, so an element path must still be
      // qualified (`products.quantity`) — a bare `quantity` resolves to NONE on both 3.x and 4.x.
      const source = middleSource(path, split, relative)
      // A group key keeps its call-site name (the outer GROUP BY and the decode agree); every
      // other operand is flattened under a reserved column.
      const name = groupBy.includes(out) ? out : reservedColumn(path)
      return `${source} AS ${escapeIdent(name)}`
    },
    middles,
    // The middle query projects every column under either its group key or the reserved column.
    of: (path, out) =>
      groupBy.includes(out) ? escapeIdent(out) : escapeIdent(reservedColumn(path)),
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
  const { inners, middles } = columns
  if (parts.length === 0) {
    throw compileError(
      "ValidationError",
      `${operation}: select is empty — project at least one aggregator or group key.`,
      { operation },
    )
  }
  assertGroupKeysProjected(groupBy, projectedKeys, hasExpression, operation)

  // INNER: the split idiom must be a bare idiom in the selection — aliasing it reports
  // `Missing split idiom`. Parent columns the middle query reads are projected alongside it.
  // `where` filters the PARENT rows: SurrealDB applies WHERE before SPLIT in one statement.
  const splitStatement: string[] = [
    `SELECT ${[renderPath(split), ...unique(inners)].join(", ")}`,
    `FROM ${escapeIdent(meta.name)}`,
  ]
  const where = compileWhere(mergeScope(args.where, args.scope), binds, {
    ...(isTableMeta(meta) ? { meta } : {}),
    index: options.index,
    operation,
  })
  if (where) splitStatement.push(`WHERE ${where}`)
  splitStatement.push(`SPLIT ${renderPath(split)}`)

  let splitRows = `(${splitStatement.join(" ")})`
  // `splitWhere` filters the ELEMENT rows. The key is rebased onto the split field because the
  // rows of the SPLIT subquery still carry the element under the split idiom (`products.quantity`).
  if (args.splitWhere !== undefined) {
    const predicate = compileWhere(args.splitWhere, binds, { operation, prefix: split })
    if (predicate !== undefined) splitRows = `(SELECT * FROM ${splitRows} WHERE ${predicate})`
  }

  // MIDDLE: flatten each operand into a scalar BEFORE the outer GROUP BY. When the select only
  // uses `count()`, there is nothing to project and the outer query reads the split rows directly.
  const from =
    middles.length > 0 ? `(SELECT ${unique(middles).join(", ")} FROM ${splitRows})` : splitRows
  const sql = [
    `SELECT ${parts.join(", ")}`,
    `FROM ${from}`,
    ...aggregateTail(args, groupBy, binds, operation),
  ]

  return {
    projection: { fields, includes: [], omit: [], star: false, value: false },
    sql: applyHaving(sql.join(" "), args.having, binds, operation),
  }
}
