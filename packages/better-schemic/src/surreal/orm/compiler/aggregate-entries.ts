/* eslint-disable write-good-comments/write-good-comments -- Comments record the split/fragment lowering contract. */
/**
 * The `select` compilation SHARED by every combine lowering — the single place an
 * `combine({ select })` entry becomes SQL.
 *
 * Two lowerings consume it: the plain one (`SELECT … FROM t GROUP …`) and the split one
 * (`combine({ split })` — UNWIND in an inner subquery, GROUP outside; see `combine-split.ts`).
 * They read the same `select`, dispatch the same entry shapes and render the same aggregator calls.
 * They differ  in how a path becomes a column (the path itself vs. the reserved column the
 * inner subquery flattened it into) and in what the operand guard can prove — both expressed as a
 * {@link ColumnResolver}. That keeps ONE loop instead of two edited in lockstep, so a new aggregator
 * or a changed operator table can no longer land in one half and  disagree with the other.
 */
import { escapeIdentSafe as escapeIdent } from "../../ident"
import type { ModelMeta } from "../meta"

import type { AggregateArgs } from "./aggregate"
import { assertAggregateOperand } from "./aggregate-operand"
import { type ProjectedField, projectedFieldFor } from "./projection"
import { SPLIT_ALIAS_PREFIX } from "./reserved"
import { compileOrderBy } from "./select"
import {
  type Binds,
  compileError,
  datetimeLiteral,
  describeValue,
  durationLiteral,
  isLowerableValue,
  isPlainObject,
  nonNegativeInt,
  pathList,
  pathSegments,
  renderPath,
  renderValue,
} from "./shared"

/**
 * The math aggregators (API name -> `math::<fn>`). `avg` maps to `math::mean`: SurrealDB 3.x has no
 * `math::avg` (live-verified — it's a parse error), while the API keeps the SQL-familiar name.
 */
export const MATH_OPS: Readonly<Record<string, string>> = {
  avg: "mean",
  max: "max",
  median: "median",
  min: "min",
  stddev: "stddev",
  sum: "sum",
  variance: "variance",
} as const

/** The value aggregators: `collect` keeps every value, `distinct` deduplicates. */
export const VALUE_OPS: Readonly<Record<string, string>> = {
  collect: "array::group",
  distinct: "array::distinct",
} as const

/** Look up an operator by an arbitrary user key — the index signature hides the missing-key case. */
function opOf(table: Readonly<Record<string, string>>, key: string): string | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined
}

/** `min`/`max` return ONE value of the field's own type; every other math op returns a number. */
function scalarOp(op: string): boolean {
  return op === "min" || op === "max"
}

/** True when `op` is an aggregator this compiler knows (so the guard and the call agree). */
function isAggregator(op: string): boolean {
  return opOf(MATH_OPS, op) !== undefined || opOf(VALUE_OPS, op) !== undefined
}

/**
 * The decode leaf an aggregator's result gets.
 *
 * Three shapes, and the difference is load-bearing:
 * - `collect`/`distinct` return an ARRAY of the column's own type, so the column's codec applies —
 *   with `each: true`;
 * - `min`/`max` return ONE value of the column's own type (`min(price)` is a price), so the codec
 *   applies unchanged;
 * - every OTHER math op returns a number the SERVER computed (`math::mean(int)` is a float, `sum`
 *   is a float). The column's codec does not apply to it — decoding `math::mean(age)` through the
 *   `int` codec of `age` rejects the server's own answer — so the leaf is  blank.
 */
function aggregatedLeaf(op: string, leaf: ProjectedField): ProjectedField {
  if (opOf(VALUE_OPS, op) !== undefined) return { ...leaf, each: true }

  if (scalarOp(op)) return leaf

  return { each: false, expr: "", out: leaf.out, source: leaf.source }
}

/**
 * Render one aggregator over an already-rendered column: `math::sum(_split_qty)`, `array::group(x)`.
 * The column is the caller's job, so both lowerings share the operator table.
 */
function aggregateCall(op: string, column: string, operation: string): string {
  const math = opOf(MATH_OPS, op)

  if (math !== undefined) return `math::${math}(${column})`

  const value = opOf(VALUE_OPS, op)

  if (value !== undefined) return `${value}(${column})`

  throw compileError(
    "ValidationError",
    `${operation}: unknown aggregator "${op}" — use ${[...Object.keys(MATH_OPS), ...Object.keys(VALUE_OPS)].join("/")}, or a surql fragment.`,
    { operation },
  )
}

/**
 * How one lowering turns a `select` path into the column an aggregator reads, what the inner SPLIT
 * subquery must project for that column to exist, and how much the schema can prove about the
 * operand.
 */
export type ColumnResolver = {
  /**
   * A server-side expression entry. The plain lowering evaluates it once per group; the split
   * lowering evaluates it once per split ROW (inside the subquery), which is the  way a fragment
   * can read the element. Returns the SQL for the OUTER select.
   */
  fragment?(expr: string, key: string): string
  /** Refuse an operand the schema knows to be un-aggregatable (teaching error). */
  guard?(key: string, op: string, operand: string, operation: string): void
  /**
   * The SQL the SPLIT subquery must project for `path`/`out`; absent when there is no inner query,
   * or `undefined` for a path the split idiom already provides (an element field).
   */
  inner?(path: string, out: string): string | undefined
  /**
   * The SQL the inner SPLIT subquery must project. REQUIRED (the plain lowering passes `[]`): the
   * resolver owns the list because a `fragment` entry contributes to it mid-loop, so an optional
   * field here would mean a silent empty list for a lowering that forgot to provide one.
   */
  readonly inners: string[]
  /**
   * The SQL the MIDDLE subquery must project for `path`/`out`. Only the split lowering has one:
   * the inner SPLIT rows still carry the ARRAY, so every operand has to be flattened to a scalar
   * before the outer GROUP BY reads it (SurrealDB 4.x resolves `products.quantity` on the source
   * array and returns an array, not the element's value).
   */
  middle?(path: string, out: string): string | undefined
  /** The middle-query projections, collected alongside {@link inners}. Empty for the plain lowering. */
  readonly middles: string[]
  /**
   * The column expression an aggregator or leaf reads for `path`, projected under the entry's
   * OUTPUT KEY `out`. `out` matters: a `groupBy` names the output key, so  the resolver can tell
   * a group key (kept as-is) from an operand (flattened under a reserved column).
   */
  of(path: string, out: string): string
  /**
   * Extra path segments every decode leaf inherits — the split ELEMENT's prefix, so
   * `products[*].price` decodes with the element's codec rather than the array field's.
   */
  prefix(): readonly string[]
}

/**
 * The plain resolver: the path IS the column, nothing projects it in front of it, and every operand
 * judgs it against the table's own columns.
 */
export function directColumns(meta: ModelMeta): ColumnResolver {
  return {
    guard: (key: string, op: string, operand: string, operation: string): void => {
      assertAggregateOperand(meta, key, op, operand, operation)
    },
    inners: [],
    middles: [],
    of: (path) => renderPath(path),
    prefix: () => [],
  }
}

/** The compiled `select`: the projected SQL, the decode leaves, and the group-key spellings. */
export type CompiledSelect = {
  /** One decode leaf per entry, in entry order. */
  fields: ProjectedField[]
  /** Whether any entry is a server-side expression (then the group-key check is the server's). */
  hasExpression: boolean
  /** What the SPLIT subquery must project; empty for a plain combine. */
  inners: string[]
  /** What the MIDDLE subquery must project; empty for a plain combine. */
  middles: string[]
  /** The `SELECT` list, each entry aliased to its own key. */
  parts: string[]
  /**
   * Every spelling a `groupBy` key may take: the OUTPUT key of an alias AND the path it projects.
   * SurrealDB accepts both (`SELECT tenant AS t … GROUP BY t` and `… GROUP BY tenant` — live 3.3.4),
   * so an aliased group key must not rejects it for "not being its own path".
   */
  projectedKeys: Set<string>
}

/**
 * Compile the `select` entries into SQL + decode leaves.
 *
 * One loop, two lowerings — the  thing that varies is the {@link ColumnResolver}.
 *
 * `select` takes it as a validated non-empty plain object: both callers run
 * {@link assertAggregateShape} first, so re-checking the shape here would be a second copy of a
 * guard that cannot fire.
 */
export function compileAggregateSelect(
  meta: ModelMeta,
  select: Record<string, unknown>,
  binds: Binds,
  operation: string,
  columns: ColumnResolver,
): CompiledSelect {
  const parts: string[] = []
  const fields: ProjectedField[] = []
  const projectedKeys = new Set<string>()
  const { inners, middles } = columns
  let hasExpression = false
  const prefix = columns.prefix()
  /** Project `path` under the output name `out`, recording the inner/middle SQL the split needs. */
  const column = (path: string, out: string): string => {
    const inner = columns.inner?.(path, out)
    if (inner !== undefined) inners.push(inner)
    const middle = columns.middle?.(path, out)
    if (middle !== undefined) middles.push(middle)

    const expr = columns.of(path, out)
    return expr === escapeIdent(out) ? expr : `${expr} AS ${escapeIdent(out)}`
  }

  Object.entries(select).forEach(([key, entry]) => {
    if (entry === undefined || entry === false) return

    if (entry === true) {
      // `_count` is the count() shorthand; any other `true` projects the field itself.
      if (key === "_count") {
        parts.push("count() AS _count")
        fields.push({
          each: false,
          expr: "count()",
          out: [key],
          source: [key],
        })
        projectedKeys.add(key)
        return
      }
      parts.push(column(key, key))
      projectedKeys.add(key)
      fields.push(projectedFieldFor(meta, [key], [key], [key]))
      return
    }
    if (typeof entry === "string") {
      // `{ customerName: "customer.name" }` — the ALIAS is the output key; the path it projects is a
      // valid group key too (the server accepts both spellings).
      parts.push(column(entry, key))
      projectedKeys.add(key)
      projectedKeys.add(entry)
      fields.push(projectedFieldFor(meta, [key], [key], pathSegments(entry)))
      return
    }
    if (isPlainObject(entry)) {
      const ops = Object.entries(entry).filter(([, v]) => v !== undefined)
      if (ops.length !== 1) {
        throw compileError(
          "ValidationError",
          `${operation}: select."${key}" must be one aggregator (got ${describeValue(entry)}).`,
          { operation },
        )
      }
      const [op, operand] = ops[0]
      if (isLowerableValue(operand)) {
        // An expression operand (`{ sum: surql`quantity * price` }`). A bare path inside the
        // fragment still goes through the SAME operand guard when it is a plain string-like path;
        // a computed expression is honest about being evaluated by the server.
        if (!isAggregator(op)) {
          throw compileError(
            "ValidationError",
            `${operation}: select."${key}".${op} is not an aggregator (got ${op}).`,
            { operation },
          )
        }
        let expr = renderValue(operand, binds, binds.ctx())
        if (columns.middle !== undefined) {
          // `split`: the expression reads the SPLIT ELEMENT, so it is projected in the MIDDLE
          // subquery (where the element is already one row) and aggregated from its reserved alias
          // in the outer GROUP BY. Projecting it in the SPLIT subquery would multiply it by the
          // whole source array on 4.x (`products.quantity * products.price` -> array * array).
          const alias = `${SPLIT_ALIAS_PREFIX}expr_${key}`
          middles.push(`${expr} AS ${escapeIdent(alias)}`)
          expr = escapeIdent(alias)
        }
        parts.push(`${aggregateCall(op, expr, operation)} AS ${escapeIdent(key)}`)
        projectedKeys.add(key)
        fields.push({ each: false, expr: key, out: [key], source: [key] })
        return
      }
      if (typeof operand !== "string" || !operand) {
        throw compileError(
          "ValidationError",
          `${operation}: select."${key}".${op} must be a field path or a fragment.`,
          { operation },
        )
      }
      if (isAggregator(op)) columns.guard?.(key, op, operand, operation)

      const leaf = projectedFieldFor(meta, [key], [key], [...prefix, ...pathSegments(operand)])
      parts.push(`${aggregateCall(op, columns.of(operand, key), operation)} AS ${escapeIdent(key)}`)
      projectedKeys.add(key)
      const inner = columns.inner?.(operand, key)
      if (inner !== undefined) inners.push(inner)
      const middle = columns.middle?.(operand, key)
      if (middle !== undefined) middles.push(middle)

      fields.push(aggregatedLeaf(op, leaf))
      return
    }
    if (isLowerableValue(entry)) {
      hasExpression = true
      const expr = renderValue(entry, binds, binds.ctx())
      parts.push(columns.fragment?.(expr, key) ?? `${expr} AS ${escapeIdent(key)}`)
      projectedKeys.add(key)
      fields.push({ each: false, expr, out: [key], source: [key] })
      return
    }
    throw compileError(
      "ValidationError",
      `${operation}: select entry "${key}" must be true, a path, an aggregator object or a fragment (got ${describeValue(entry)}).`,
      { operation },
    )
  })

  return { fields, hasExpression, inners, middles, parts, projectedKeys }
}

/**
 * The clause suffix every combine shares: `GROUP BY`/`GROUP ALL`, then `ORDER BY`/`LIMIT`/`START`
 * (plus `TIMEOUT`, and `VERSION` on the plain lowering ). Returned as an array so the caller
 * splices it onto whichever statement it built.
 */
export function aggregateTail(
  args: AggregateArgs,
  groupBy: readonly string[],
  binds: Binds,
  operation: string,
  options: { readonly version?: boolean } = {},
): string[] {
  const tail: string[] = [
    groupBy.length > 0
      ? `GROUP BY ${groupBy.map((path) => renderPath(path)).join(", ")}`
      : "GROUP ALL",
  ]
  if (args.orderBy !== undefined) tail.push(compileOrderBy(args.orderBy, binds, operation))

  if (args.limit !== undefined)
    tail.push(`LIMIT ${binds.add(nonNegativeInt(args.limit, "limit", operation))}`)

  if (args.start !== undefined)
    tail.push(`START ${binds.add(nonNegativeInt(args.start, "start", operation))}`)

  if (options.version === true && args.version !== undefined)
    tail.push(`VERSION ${datetimeLiteral(args.version, operation)}`)

  if (args.timeout !== undefined) tail.push(`TIMEOUT ${durationLiteral(args.timeout, operation)}`)

  return tail
}

/**
 * The guards BOTH lowerings run before compiling anything: `groupBy` is a path list, `groupBy` and
 * `groupAll` are alternatives (never both), and `select` is a non-empty object. Returns the group
 * keys so the caller doesn't re-validate them.
 */
export function assertAggregateShape(args: AggregateArgs, operation: string): string[] {
  const groupBy = [...pathList(args.groupBy, "groupBy", operation)]
  if (groupBy.length > 0 && args.groupAll === true) {
    throw compileError(
      "ClauseNotSupported",
      `${operation}: pass "groupBy" OR "groupAll", not both.`,
      { operation },
    )
  }
  if (!isPlainObject(args.select) || Object.keys(args.select).length === 0) {
    throw compileError(
      "ValidationError",
      `${operation}: select must be a non-empty object of aggregators/group keys (got ${describeValue(args.select)}).`,
      { operation },
    )
  }
  return groupBy
}

/**
 * Every `groupBy` key must be in the projection (SurrealDB: "Missing group idiom"). Guarded
 * when the projection is statically analyzable — an expression entry makes the check the server's.
 */
export function assertGroupKeysProjected(
  groupBy: readonly string[],
  projectedKeys: ReadonlySet<string>,
  hasExpression: boolean,
  operation: string,
): void {
  if (groupBy.length === 0 || hasExpression) return

  groupBy.forEach((key) => {
    if (!projectedKeys.has(key)) {
      throw compileError(
        "ValidationError",
        `${operation}: groupBy key "${key}" is missing from select — add it as \`${key}: "${key}"\` (SurrealDB requires every group key in the projection).`,
        { operation },
      )
    }
  })
}
