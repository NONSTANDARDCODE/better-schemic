/* eslint-disable write-good-comments/write-good-comments, @typescript-eslint/no-unused-vars -- Comments record the schema and SurrealSQL contracts where a rewrite would lose meaning. */
/**
 * The type-level read surface: the `select`/`orderBy`/clause args and the result they produce.
 *
 * The result inferrs it from the ARGS LITERAL (`const A extends FindManyArgs<TD>`), like
 * better-drizzle's `PayloadForArgs`: `select` -> projected shape, `omit` -> the row minus keys,
 * `value` -> the single expression's type, `` -> a single object instead of an array, and
 * `split` -> the split field becomes its ELEMENT type (the statement unfolds the array).
 *
 * ```ts
 * const rows = await client.users.findMany({
 *   select: { id: true, name: true, upper: surql`string::uppercase(name)`.as<string>() },
 *   where: { age: { gte: 18 } },
 * });
 * // rows: { id: RecordId; name: string; upper: string }[]
 * ```
 */
import type { BoundQuery } from "surrealdb"

import type { Surql } from "../../frag"
import type { App, TableDef } from "../../pure"
import type { FieldRef } from "../../surql/predicate"
import type {
  ExecutionControlsResult,
  ExplainResult,
  PreparedResult,
  RowHelpers,
  SqlPreview,
  ThrowingResult,
} from "../results"

import type { CallContext } from "./context"
import type { IncludeArg, WithIncludes } from "./include"
import type { AnyTableDef, ElementOf, SchemaInput } from "./schema"
import type { RetryOptions } from "./transaction"
import type { MaxDepth, RowRefs, WhereInput } from "./where"

/** Any fragment usable as a projection expression. */
export type SelectExpr = Surql

/** The result type a projection fragment carries (`unknown` for an untyped tag output). */
export type FragmentResult<F> =
  F extends Surql<infer R> ? (R extends [infer T] ? T : unknown) : unknown

type NonNullish<T> = T extends null | undefined ? never : T

/** Flatten intersections for readable hovers. */
export type Simplify<T> = { [K in keyof T]: T[K] }

/** Resolve a dotted/bracketed path against a decoded type (`address.city`, `contacts[*].type`). */
export type PathValue<T, P extends string> = P extends `${infer H}[*].${infer R}`
  ? H extends keyof NonNullish<T>
    ? PathValue<ElementOf<NonNullish<T>[H]>, R>[]
    : unknown
  : P extends `${infer H}[${string}].${infer R}`
    ? H extends keyof NonNullish<T>
      ? PathValue<ElementOf<NonNullish<T>[H]>, R>
      : unknown
    : P extends `${infer H}.${infer R}`
      ? H extends keyof NonNullish<T>
        ? Descend<NonNullish<T>[H], R>
        : unknown
      : P extends `${infer H}[*]`
        ? H extends keyof NonNullish<T>
          ? ElementOf<NonNullish<T>[H]>[]
          : unknown
        : P extends `${infer H}[${string}]`
          ? H extends keyof NonNullish<T>
            ? ElementOf<NonNullish<T>[H]>
            : unknown
          : P extends keyof NonNullish<T>
            ? NonNullish<T>[P]
            : unknown

/** Descend into a value: through arrays the projected leaf becomes an array of leaves. */
type Descend<T, R extends string> =
  NonNullish<T> extends readonly unknown[]
    ? PathValue<ElementOf<NonNullish<T>>, R>[]
    : PathValue<NonNullish<T>, R>

/** The nested output shape a path key produces (`address.city` -> `{ address: { city: V } }`). */
export type PathShape<P extends string, V> = P extends `${infer H}.${infer R}`
  ? { [K in StripBrackets<H>]: PathShape<R, V> }
  : { [K in StripBrackets<P>]: V }

/** Strip the trailing `[n]`/`[*]` from a path segment (`contacts[*]` -> `contacts`). */
type StripBrackets<S extends string> = S extends `${infer H}[${string}]` ? StripBrackets<H> : S

/** A nested select over a value shape (`{ address: { city: true } }`). */
export type ShapeSelect<T> =
  NonNullish<T> extends readonly unknown[]
    ? ShapeSelect<ElementOf<NonNullish<T>>>
    : {
        [K in keyof NonNullish<T>]?: SelectEntry<NonNullish<T>[K]>
      }

/** The value a `select` entry accepts. */
export type SelectEntry<T = unknown> =
  FieldRef<T> | SelectExpr | ShapeSelect<T> | string | true | undefined

/**
 * A projection object — ONE object type so known fields, dotted/bracketed paths, aliases and
 * expressions can MIX in the same literal (a union of per-form members would reject mixed usage).
 * Known keys keep their precise entry types; unknown keys are aliases (checked by the runtime).
 */
export type SelectObject<TD extends AnyTableDef> = {
  [K in keyof App<TD>]?: SelectEntry<App<TD>[K]>
} & Record<`${string}.${string}` | `${string}[${string}]${string}`, SelectEntry | undefined> &
  Record<string, SelectEntry> & {
    "*"?: true
  }

/** The `select` argument: an array of field names or a projection object. */
/** Callback form of `select` — returns refs/expressions, invoked once at compile time. */
export type SelectCallback<TD extends AnyTableDef> = (
  row: RowRefs<App<TD>>,
) => readonly (keyof App<TD> & string)[] | SelectExpr | SelectObject<TD>

export type SelectArg<TD extends AnyTableDef> =
  readonly (keyof App<TD> & string)[] | SelectCallback<TD> | SelectObject<TD>

/** A nested direction map: `{ name: { last: "asc" } }` → `name.last ASC`. */
export type OrderByDirection =
  "asc" | "desc" | SelectExpr | { readonly [key: string]: OrderByDirection }

/** One `orderBy` entry: `{ field: 'asc' | 'desc' }`, a nested path map, an alias, or a fragment. */
export type OrderByEntry<TD extends AnyTableDef> =
  | BoundQuery
  | SelectExpr
  | ({
      [K in keyof App<TD>]?: OrderByDirection
    } & Record<string, OrderByDirection>)

/** The array form of `orderBy` — also the form `cursor` requires for its tiebreaker logic. */
export type OrderByArg<TD extends AnyTableDef> = readonly OrderByEntry<TD>[]

/** Callback form of `orderBy` — `u => ({ age: "desc" })` or `u => u.age.desc()`. */
export type OrderByCallback<TD extends AnyTableDef> = (
  row: RowRefs<App<TD>>,
) => OrderByArg<TD> | OrderByEntry<TD> | SelectExpr

/** `orderBy` accepts a map, an array or a callback; all lower to the same `ORDER BY`. */
export type OrderByInput<TD extends AnyTableDef> =
  OrderByArg<TD> | OrderByCallback<TD> | OrderByEntry<TD>

/** `with: { index }` / `with: { noIndex: true }`. */
export type WithArg = {
  index?: readonly string[] | string
  noIndex?: boolean
}

/** `range: { start, end, inclusive? }` — record-id bounds (`users:1..=100`). */
export type RangeArg = {
  end: string | { toString(): string }
  /** Include the end bound (`..=` instead of `..`). Default `false`. */
  inclusive?: boolean
  start: string | { toString(): string }
}

/** A `groupBy` key: a known field (autocompleted) or any dotted/bracketed path. */
export type GroupByKey<TD extends AnyTableDef> = (keyof App<TD> & string) | (string & {})

/** Every read clause (what `findMany`/`findFirst`/`findOne` accept). */
export type ReadArgs<TD extends AnyTableDef, S = SchemaInput> = {
  /** Per-call namespace/database override (`context: { database: "analytics" }`). */
  context?: CallContext
  /** Return the `EXPLAIN` plan instead of executing. */
  explain?: boolean
  groupAll?: boolean
  groupBy?: readonly GroupByKey<TD>[]
  /** Relation hydration (`FETCH`/traversal/`_count`) — M3. */
  include?: IncludeArg<TD, S>
  limit?: number
  /** Hook/plugin metadata (consumed in M6). */
  meta?: Record<string, unknown>
  omit?: readonly (keyof App<TD> & string)[]
  only?: boolean
  orderBy?: OrderByInput<TD>
  range?: RangeArg
  /** Client-side deadline (ms); not the SurrealQL `TIMEOUT` clause. */
  requestTimeout?: number
  /** Replay a retryable failure (single statement or transaction only). */
  retry?: RetryOptions
  select?: SelectArg<TD>
  /** Abandon the wait when this signal aborts. */
  signal?: AbortSignal
  split?: keyof App<TD> & string
  start?: number
  /** Number = milliseconds; string = a SurrealQL duration (`'10s'`, `'500ms'`). */
  timeout?: number | string
  value?: boolean
  version?: Date | string
  where?: WhereInput<TD, S>
  with?: WithArg
}

/** `findMany` args. */
export type FindManyArgs<TD extends AnyTableDef, S = SchemaInput> = ReadArgs<TD, S>

/** `findFirst`/`findOne` args. */
export type FindOneArgs<TD extends AnyTableDef, S = SchemaInput> = ReadArgs<TD, S>

/** The clauses `count`/`exists` accept (no projection/order — they don't apply). */
export type CountArgs<TD extends AnyTableDef, S = SchemaInput> = {
  /** Per-call namespace/database override. */
  context?: CallContext
  /** Return the `EXPLAIN` plan instead of executing. */
  explain?: boolean
  /** Hook/plugin metadata (consumed in M6). */
  meta?: Record<string, unknown>
  range?: RangeArg
  /** Number = milliseconds; string = a SurrealQL duration (`'10s'`, `'500ms'`). */
  timeout?: number | string
  version?: Date | string
  where?: WhereInput<TD, S>
  with?: WithArg
}

/**
 * A read result: a lazy thenable with `.explain()` and `.toSQL()`, or the plan itself with
 * `explain: true` (which also carries `.toSQL()`).
 */
export type ReadResult<T, A> = Previewable<Explainable<Promise<T>, A>> &
  ExecutionControlsResult &
  (A extends { explain: true } ? unknown : RowHelpers<T> & PreparedResult<T>)

/** A throwing read result (may miss) with the same `.explain()`/`.toSQL()` augmentations. */
export type ThrowingReadResult<T, A> = Previewable<Explainable<ThrowingResult<T>, A>> &
  ExecutionControlsResult &
  (A extends { explain: true } ? unknown : RowHelpers<T> & PreparedResult<T>)

/** The `.explain()` dispatch shared by every read result. */
type Explainable<Base, A> = A extends { explain: true }
  ? Promise<ExplainResult>
  : Base & { explain(): Promise<ExplainResult> }

/** `.toSQL()` is server-free: it returns the compiled script without running a round-trip. */
type Previewable<Base> = Base & { toSQL(): SqlPreview }

/**
 * `findUnique` args — a `where` requirs it and must target the `id` or a single-field UNIQUE
 * index. Which fields are unique is runtime schema metadata (`TableDef.config.indexes`), so the
 * type ALSO pins the target: `where` must contain `id` or a single-field UNIQUE index (a typo is
 * now a compile error); the runtime keeps `UniqueTargetRequired` as the backstop for dynamic
 * delegates and schemaless tables.
 */
type KnownFields<TD extends AnyTableDef> = keyof App<TD> & string

/**
 * Composite unique index: the type cannot see WHICH pairs are unique (that metadata lives in the
 * table config, not its generics), but it can require at least two KNOWN fields — so a single
 * non-unique field like `{ age: 30 }` is still rejected at compile time.
 */
type MultiFieldTarget<TD extends AnyTableDef, S = SchemaInput> = {
  [K1 in KnownFields<TD>]: {
    [K2 in Exclude<KnownFields<TD>, K1>]: WhereInput<TD, S> & Readonly<Record<K1 | K2, unknown>>
  }[Exclude<KnownFields<TD>, K1>]
}[KnownFields<TD>]

export type UniqueTargetWhere<TD extends AnyTableDef, S = SchemaInput> =
  | MultiFieldTarget<TD, S>
  | (WhereInput<TD, S> &
      {
        [K in UniqueTiebreaker<TD>]: Readonly<Record<K, unknown>>
      }[UniqueTiebreaker<TD>])

export type FindUniqueArgs<TD extends AnyTableDef, S = SchemaInput> = {
  where: UniqueTargetWhere<TD, S>
} & Omit<
  ReadArgs<TD, S>,
  "groupAll" | "groupBy" | "limit" | "only" | "orderBy" | "range" | "split" | "start"
>

/** The shape of a nested select over a value type. */
type ShapeResult<T, Sel> = Simplify<
  {
    [
      K in keyof Sel as Exclude<Sel[K], undefined> extends true ? K : never
    ]: K extends keyof NonNullish<T> ? NonNullish<T>[K] : unknown
  } & {
    [K in keyof Sel as Exclude<Sel[K], undefined> extends string ? K : never]: Exclude<
      Sel[K],
      undefined
    > extends string
      ? PathValue<NonNullish<T>, Exclude<Sel[K], undefined>>
      : never
  } & {
    [K in keyof Sel as Exclude<Sel[K], undefined> extends SelectExpr ? K : never]: FragmentResult<
      Exclude<Sel[K], undefined>
    >
  } & {
    [
      K in keyof Sel as IsSubSelect<Exclude<Sel[K], undefined>> extends true ? K : never
    ]: K extends keyof NonNullish<T>
      ? ShapeResult<NonNullish<T>[K], Exclude<Sel[K], undefined>>
      : unknown
  }
>

/** A projection entry's value is a nested select when it's a plain object (not a fragment). */
/** True for object-like types, without the banned `object` keyword. */
type IsObjectLike<V> = [V] extends [bigint | boolean | null | number | string | symbol | undefined]
  ? false
  : unknown extends V
    ? false
    : true

type IsSubSelect<V> = V extends true
  ? false
  : V extends string
    ? false
    : V extends SelectExpr
      ? false
      : IsObjectLike<V>

/** The shape one projection entry contributes. */
type EntryShape<TD extends AnyTableDef, K extends PropertyKey, V> = V extends true
  ? K extends keyof App<TD>
    ? { [P in K]: App<TD>[P] }
    : K extends string
      ? PathShape<K, PathValue<App<TD>, K>>
      : unknown
  : V extends string
    ? Record<K, PathValue<App<TD>, V>>
    : V extends SelectExpr
      ? Record<K, FragmentResult<V>>
      : IsSubSelect<V> extends true
        ? K extends keyof App<TD>
          ? { [P in K]: ShapeResult<App<TD>[P], V> }
          : unknown
        : unknown

/** `UnionToIntersection` — merges the per-entry shapes into one object type. */
type UnionToIntersection<U> = (U extends unknown ? (x: U) => void : never) extends (
  x: infer I,
) => void
  ? I
  : never

/** The shape of a projection object over a table. */
export type SelectedShape<TD extends AnyTableDef, Sel> = Simplify<
  Sel extends readonly (infer K extends string)[]
    ? { [P in K]: P extends keyof App<TD> ? App<TD>[P] : unknown }
    : UnionToIntersection<
        {
          [K in keyof Sel]-?: K extends "*" ? never : EntryShape<TD, K, Exclude<Sel[K], undefined>>
        }[keyof Sel]
      > &
        (Sel extends { "*": true } ? App<TD> : unknown)
>

/** Apply the `split` cardinality change to a result shape. */
type ApplySplit<TD extends AnyTableDef, A, R> = A extends { split: infer S }
  ? A extends { value: true }
    ? R extends readonly unknown[]
      ? ElementOf<R>
      : R
    : S extends keyof App<TD>
      ? Simplify<Omit<R, S> & Record<S, ElementOf<App<TD>[S]>>>
      : R
  : R

/** The row type a read resolves to, dispatched by the args literal (`include` overlays keys). */
export type ResultOf<TD extends AnyTableDef, A, S = SchemaInput> = ApplySplit<
  TD,
  A,
  WithIncludes<
    TD,
    A extends { value: true }
      ? A extends { select: infer Sel }
        ? SingleValue<SelectedOf<TD, Sel>>
        : unknown
      : A extends { select: infer Sel }
        ? SelectedOf<TD, Sel>
        : A extends { omit: infer O }
          ? Simplify<Omit<App<TD>, O extends readonly (infer K extends PropertyKey)[] ? K : never>>
          : App<TD>,
    S,
    A extends { include: infer I } ? I : undefined,
    MaxDepth
  >
>

/** The value of a single-entry projection (`value: true`). */
type SingleValue<S> = S extends Record<string, infer V> ? V : unknown

/** Infer a callback projection's shape from the refs/expressions it returns. */
export type CallbackShape<R> = Simplify<{
  [K in keyof R]: R[K] extends FieldRef<infer T>
    ? T
    : R[K] extends BoundQuery | Surql
      ? unknown
      : R[K]
}>

/** The selected shape of a `select` arg — object, array, or callback. */
export type SelectedOf<TD extends AnyTableDef, Sel> = Sel extends (...args: never[]) => infer R
  ? CallbackShape<R>
  : SelectedShape<TD, Sel>

/** What `findMany` resolves to (`` unwraps the single object). */
export type FindManyResult<TD extends AnyTableDef, A, S = SchemaInput> = ReadResult<
  A extends { only: true } ? null | ResultOf<TD, A, S> : ResultOf<TD, A, S>[],
  A
>

/** What `findFirst`/`findOne` resolve to (a thenable that may miss). */
export type FindOneResult<TD extends AnyTableDef, A, S = SchemaInput> = ThrowingReadResult<
  ResultOf<TD, A, S>,
  A
>

/** The envelope of an offset page (`paginate`). */
export type PaginationInfo = {
  readonly hasNext: boolean
  readonly hasPrevious: boolean
  readonly page: number
  readonly pageCount?: number
  readonly perPage: number
  /** Present when `count` enabls it (the default). */
  readonly total?: number
  readonly type: "offset"
}

/** What `paginate` resolves to. */
export type PaginationResult<T> = {
  readonly data: T[]
  readonly pagination: PaginationInfo
}

/** A cursor value: a record id (single-id ordering) or a tuple object. */
export type CursorInput = Record<string, unknown> | string | { toString(): string }

/** The envelope of a keyset page (`cursor`). */
export type CursorInfo = {
  readonly hasNext: boolean
  readonly hasPrevious: boolean
  /** Feed back as `after`; `null` when there is no next page. */
  readonly nextCursor: CursorInput | null
  /** Feed back as `before`; `null` when there is no previous page. */
  readonly previousCursor: CursorInput | null
  readonly type: "cursor"
}

/** What `cursor` resolves to. */
export type CursorResult<T> = {
  readonly data: T[]
  readonly pagination: CursorInfo
}

/** `paginate` args: a read with a required `limit` (the page size). */
export type PaginateArgs<TD extends AnyTableDef, S = SchemaInput> = {
  /** `false` skips the count statement and probes `LIMIT n+1`. Default `true`. */
  count?: boolean
  limit: number
  start?: number
} & Omit<ReadArgs<TD, S>, "limit">

/**
 * `cursor` args: a read with a required `limit` and the keyset cursors.
 *
 * `select` does NOT need to include the `orderBy` fields: the compiler appends reserved
 * `_keyset_<n>` aliases for the missing keyset columns and reads the cursors from them (stripping
 * them afterwards), so `data` is  the selection. Cursor values carry the **raw stored
 * value** (`DateTime` for `s.datetime()`, `RecordId` for `id` — a BARE string when the column is in
 * string-id mode) — not the codec-decoded app value — so `after`/`before` round-trip without
 * precision loss (a `Date` would truncate ns to ms and the keyset predicate would skip rows created
 * in the same millisecond). `after`/`before` also accept the app forms: a bare/`table:id` string or
 * a `Date`/ISO string, coerced to the column's wire type before the bind.
 */
export type CursorArgs<TD extends AnyTableDef, S = SchemaInput> = {
  /** Rows after this cursor. */
  after?: CursorInput
  /** Rows before this cursor. */
  before?: CursorInput
  limit: number
  /**
   * The ordering, whose LAST field must be unique — a keyset page needs a tiebreaker, and the
   * table's `id` is the  one that is unique by construction.
   *
   * Typed from the schema: `.index(name, [field], { unique: true })` records the field in the
   * table's `U` parameter, so the compiler rejects an ordering that ends on a non-unique field
   * (`{ createdAt }, { id }` is the portable fix) instead of failing at runtime. A table with NO
   * declared unique index keeps the broad form, and a composite UNIQUE index does not count — its
   * fields are unique  together, which a single tiebreaker field cannot express.
   */
  orderBy?: CursorOrderBy<TD, S>
} & Omit<
  ReadArgs<TD, S>,
  "groupAll" | "groupBy" | "limit" | "only" | "orderBy" | "split" | "start" | "value"
>

/** One `orderBy` entry of a cursor: a field plus its direction. */
export type CursorOrderEntry<F extends string = string> = Partial<Record<F, "asc" | "desc">>

/**
 * The `orderBy` of a `cursor`, restricted to orderings whose LAST field is unique.
 *
 * `U` is the table's single-field-UNIQUE union (`""` when none declars it, so a table without a
 * unique index keeps accepting any ordering and the runtime guard stays the backstop).
 */
export type CursorOrderBy<TD extends AnyTableDef, S = SchemaInput> =
  | readonly [
      order: CursorOrderEntries<OrderByArg<TD>>,
      tiebreaker: CursorOrderEntry<UniqueTiebreaker<TD>>,
    ]
  | readonly [tiebreaker: CursorOrderEntry<UniqueTiebreaker<TD>>]

/** Normalize a read's `orderBy` into single-field entries (a fragment list widens to `{ [k] }`). */
type CursorOrderEntries<O> = O extends readonly (infer E)[]
  ? E extends Record<string, unknown>
    ? E
    : CursorOrderEntry
  : O extends Record<string, unknown>
    ? O
    : CursorOrderEntry

/** `id` plus every field declared with a single-field UNIQUE index. */
export type UniqueTiebreaker<TD extends AnyTableDef> =
  "id" | (TD extends TableDef<string, infer _S, infer U> ? U & string : never)

/** What `findUnique` resolves to (a thenable that may miss). */
export type FindUniqueResult<TD extends AnyTableDef, A, S = SchemaInput> = ThrowingReadResult<
  ResultOf<TD, A, S>,
  A
>

/** The field an `combine({ split })` unfolds: an array/set column of the table. */
export type SplitPath<TD extends AnyTableDef> = ArrayFieldNames<App<TD>>

/** The array/set column names of a table's app shape. */
type ArrayFieldNames<A> = {
  [K in keyof A]-?: NonNullable<A[K]> extends readonly unknown[] ? K & string : never
}[keyof A] &
  string

/** A field usable by an aggregator: a known column or a dotted/bracketed path. */
export type AggField<TD extends AnyTableDef> = `${string}.${string}` | (keyof App<TD> & string)

/** The value an aggregator operand. */
type AggValue<TD extends AnyTableDef, F> =
  F extends Surql<[infer T]>
    ? T
    : F extends keyof App<TD>
      ? App<TD>[F]
      : F extends string
        ? // With `split`, an operand names a field of the split ELEMENT (`lines[*].label`): the
          // bracketed segment indexes the array, so the value is the element's field — resolvable
          // from this table's own app shape, and `unknown` when the element is a bare record link.
          SplitElementValue<App<TD>, F>
        : unknown

/** The value of a split operand path (`lines[*].label`) against the table's app shape. */
type SplitElementValue<A, F extends string> = F extends `${infer Head}[*].${infer Rest}`
  ? Head extends keyof A
    ? ElementOf<NonNullable<A[Head]>> extends infer Elem
      ? Elem extends Record<Rest, infer V>
        ? V
        : unknown
      : unknown
    : unknown
  : PathValue<A, F>

/** A field path OR a server-side expression (a `surql` fragment) as an aggregator operand. */
export type AggOperand<TD extends AnyTableDef> = AggField<TD> | SelectExpr

/** One aggregator object (`{ sum: 'age' }`, `{ sum: surql`qty * price` }`). */
export type Aggregator<TD extends AnyTableDef> = {
  avg?: AggOperand<TD>
  collect?: AggOperand<TD>
  distinct?: AggOperand<TD>
  max?: AggOperand<TD>
  median?: AggOperand<TD>
  min?: AggOperand<TD>
  stddev?: AggOperand<TD>
  sum?: AggOperand<TD>
  variance?: AggOperand<TD>
}

/** An combine select entry: `_count: true`, a path alias, an aggregator, or a fragment. */
export type AggregateEntry<TD extends AnyTableDef> =
  Aggregator<TD> | (keyof App<TD> & string) | SelectExpr | (string & {}) | true

/** The combine `select` — keyed by output name. */
export type AggregateSelect<TD extends AnyTableDef> = Record<string, AggregateEntry<TD> | undefined>

/** A predicate over the grouped/aliased rows (lowered to a wrapper SELECT). */
export type HavingArg = Readonly<Record<string, unknown>> | SelectExpr

/** The clauses `aggregate` accepts. */
export type AggregateArgs<TD extends AnyTableDef, S = SchemaInput> = {
  /** Per-call namespace/database override. */
  context?: CallContext
  /** Return the `EXPLAIN` plan instead of executing. */
  explain?: boolean
  groupAll?: boolean
  groupBy?: readonly GroupByKey<TD>[]
  /** Filter over the grouped/aliased rows — lowered to a wrapper SELECT (no native HAVING). */
  having?: HavingArg
  limit?: number
  /** Hook/plugin metadata (consumed in M6). */
  meta?: Record<string, unknown>
  orderBy?: OrderByInput<TD>
  select: AggregateSelect<TD>
  /**
   * UNWIND the rows by this array/set field before grouping (UNWIND + GROUP). SurrealDB evaluates
   * `SPLIT` before `GROUP`, so the split runs in an inner subquery and the grouping happens over its
   * rows; an aggregator operand then names a field of the split **ELEMENT**
   * (`{ sum: "lines[*].quantity" }`). `where` filters the PARENT rows; `splitWhere` filters
   * the ELEMENTS after the split and before the grouping.
   */
  split?: SplitPath<TD>
  /** Filter over the split ELEMENT rows (e.g. `{ quantity: { gt: 1 } }`). */
  splitWhere?: Readonly<Record<string, unknown>> | SelectExpr
  start?: number
  /** Number = milliseconds; string = a SurrealQL duration (`'10s'`, `'500ms'`). */
  timeout?: number | string
  version?: Date | string
  where?: WhereInput<TD, S>
  with?: WithArg
}

/** The shape one combine entry contributes. */
type AggEntryShape<TD extends AnyTableDef, K extends PropertyKey, V> = V extends true
  ? Record<K, K extends "_count" ? number : unknown>
  : V extends string
    ? Record<K, PathValue<App<TD>, V>>
    : V extends SelectExpr
      ? Record<K, FragmentResult<V>>
      : V extends Record<infer Op, infer F>
        ? Record<K, AggOpResult<TD, Op & string, F>>
        : Record<K, unknown>

/** The result one aggregator operator (`sum/avg/…` -> number, `collect` -> array, …). */
type AggOpResult<TD extends AnyTableDef, Op extends string, F> = [Op] extends [never]
  ? unknown
  : Op extends "avg" | "median" | "stddev" | "sum" | "variance"
    ? number
    : Op extends "max" | "min"
      ? AggValue<TD, F>
      : Op extends "collect" | "distinct"
        ? AggValue<TD, F>[]
        : unknown

/** The row shape `combine` resolves to (per select entry). */
export type AggregateShape<TD extends AnyTableDef, Sel> = Simplify<
  UnionToIntersection<
    {
      [K in keyof Sel]-?: AggEntryShape<TD, K, Exclude<Sel[K], undefined>>
    }[keyof Sel]
  >
>
