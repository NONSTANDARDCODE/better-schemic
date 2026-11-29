/* eslint-disable write-good-comments/write-good-comments -- Comments record the schema and SurrealSQL contracts where a rewrite would lose meaning. */
/** True for object-like types, without the banned `object` keyword. */
type IsObjectLike<V> = [V] extends [bigint | boolean | null | number | string | symbol | undefined]
  ? false
  : unknown extends V
    ? false
    : true

/**
 * The type-level write surface: the args every write op accepts and the envelopes they resolve to.
 * Result shapes dispatch on the `return` literal (mirroring how reads dispatch on `select`), and
 * `data` accepts `surql` expression fragments wherever a value fits — the codec validates the
 * literal fields, the server enforces what an expression produces.
 *
 * Cardinality honesty: singular ops (`update`/`patch`/`delete`) return `ThrowingResult` (the row may
 * not exist); `create`/`insert`/`upsert` always produce a row (or nothing with `return:'none'`);
 * every batch returns a `BatchResult` whose `count` is `undefined` when `return:'none'` hides it,
 * and a flat JSON Patch list with `return:'diff'`.
 */
import type { Decimal, Duration, Geometry, RecordId } from "surrealdb"

import type { Surql } from "../../frag"
import type { App, BareId, Create, Update } from "../../pure"
import type { BatchResult, ThrowingResult } from "../results"

import type { CallContext } from "./context"
import type {
  AnyRelationDef,
  AnyTableDef,
  EntriesOf,
  ModelKeys,
  SchemaInput,
  TableAt,
} from "./schema"
import type { ResultOf, SelectArg } from "./select"
import type { RetryOptions } from "./transaction"
import type { WhereInput } from "./where"

/** A value position in a write: the app value or a `surql` expression fragment. */
export type WriteValue<T> = Surql | Surql<[T]> | T

/** An id value a write accepts at the call site (the compiler coerces strings/numbers). */
export type RecordIdInput = number | RecordId | string

/**
 * Add the `RecordId` form wherever the app value is a string-id `BareId<N>` (nested objects/arrays
 * included) — the string-id codec's wire side accepts `string | RecordId`, so writes do too.
 * Class values (Date/Decimal/…) leave them untouched.
 */
export type RecordIdInputs<T> =
  T extends BareId<infer N>
    ? RecordId<N> | T
    : T extends readonly (infer E)[]
      ? readonly RecordIdInputs<E>[]
      : T extends Date | Decimal | Duration | Geometry | RecordId | Uint8Array
        ? T
        : IsObjectLike<T> extends true
          ? { [K in keyof T]: RecordIdInputs<T[K]> }
          : T

/**
 * A write payload: every provided field keeps its app type (plus its `RecordId` form in string-id
 * mode) OR accepts a fragment. Nested expressions inside one field render too (the field
 * bypasses the codec and the server enforces it); literal fields are codec-validated fail-fast.
 * `id` also accepts the string/number forms the compiler coerces to a `RecordId`.
 */
export type WriteData<T> = {
  [K in keyof T]: K extends "id" ? RecordIdInput : WriteValue<RecordIdInputs<T[K]>>
}

/** The numeric part of a field's app type — the values an change can carry. */
type NumericOf<T> = Extract<T, bigint | Decimal | number>

/** `unknown`/`any` fields (schemaless models) accept any numeric change. */
type IsWide<T> = unknown extends T ? true : false

/** The change markers a field accepts: numeric fields get `{increment|decrement}`, array/set
 *  fields get `{append|remove|union|at}`. */
type AdjustmentFor<T> = [NumericOf<T>] extends [never]
  ? [ElementOf<T>] extends [never]
    ? IsWide<T> extends true
      ? ArithmeticAdjustment<bigint | Decimal | number> | ArrayAdjustment
      : never
    : ArrayAdjustment
  : ArithmeticAdjustment<NumericOf<T>>

/** The element an array/set field (`readonly E[]` / `E[]`). */
type ElementOf<T> = T extends readonly (infer E)[] ? E : never

/**
 * The update payload: like {@link WriteData}, plus server-side adjustments on numeric fields
 * (`{ increment: 10 }` → `SET balance += $p`, `{ decrement: 10 }` → `SET balance -= $p`) — one
 * read-modify-write server-side, so concurrent writers can't lose an update.
 */
export type UpdateWriteData<T> = {
  [K in keyof T]: K extends "id"
    ? RecordIdInput
    : AdjustmentFor<T[K]> | WriteValue<RecordIdInputs<T[K]>>
}

/** The create payload (`DB-filled` / optional fields optional, `id` allowed). */
export type CreateData<TD extends AnyTableDef> = WriteData<Create<TD>>

/** The update payload (partial; `id`/readonly excluded by the codec shape). */
export type UpdateData<TD extends AnyTableDef> = UpdateWriteData<Update<TD>>

// --- arithmetic adjustments ----------------------------------------------------------------------

/** The operand an change accepts: a number/bigint/Decimal, or an expression fragment. */
export type ArithmeticValue<T> = Surql | Surql<[T]> | T

/**
 * The MODIFIERS an change marker accepts — they refine the one server-side write instead of
 * adding an operator (the six markers stay the same).
 *
 * `when` turns the step into `SET f = IF <when> THEN … ELSE … END`: the guard evaluats it by the
 * server on the value it's about to change, so the whole field is still ONE read-modify-write.
 * `when` accepts it by every marker EXCEPT `{ at }` — a `SET f[n]` assignment has no field
 * expression to put inside `IF`.
 *
 * `else` is the `ELSE` branch of `when`: `"keep"` (default, the no-op `ELSE f`), `"throw"`
 * (aborts the statement — in `updateMany` that means NO row writes it), or a value/`Surql`
 * rendered as `ELSE <value>`. it's rejected without a `when`.
 */
export type AdjustmentModifiers = {
  /**
   * The `ELSE` branch of `when`: `"keep"` (default → `ELSE f`), `"throw"`
   * (`ELSE THROW s"change guard failed on <field>"`, aborting the WHOLE statement), or a
   * value/expression rendered as `ELSE <value>`. Requires `when`.
   */
  readonly else?: unknown
  /** Server-side guard: `SET f = IF <when> THEN … ELSE … END`. Not accepted by `{ at }`. */
  readonly when?: Surql
}

/** `balance: { increment: 10 }` — `SET balance += $p`; with `when`, `SET balance = IF … END`. */
export type Increment<T = number> = {
  /** Numeric markers don't take `coalesce` — encoded so the union can't swallow it structurally. */
  readonly coalesce?: never
  readonly increment: ArithmeticValue<T>
} & AdjustmentModifiers

/** `balance: { decrement: 10 }` — `SET balance -= $p`; with `when`, `SET balance = IF … END`. */
export type Decrement<T = number> = {
  /** Numeric markers don't take `coalesce` — encoded so the union can't swallow it structurally. */
  readonly coalesce?: never
  readonly decrement: ArithmeticValue<T>
} & AdjustmentModifiers

/**
 * A server-side change of a numeric field. The wrapper shape reservs it in write payloads:
 * an object with  one `increment`/`decrement` key is always an change (wrap a literal
 * object with that shape in a `surql` fragment). Adjustments need an EXISTING value — they are
 * accepted by `update`/`updateMany`/`updateEach` and by the update branch of a strict `upsert`,
 * never by a create/insert.
 */
export type ArithmeticAdjustment<T = number> = Decrement<T> | Increment<T>

/**
 * `tags: { append: "new" }` — `SET tags += $p` (appends, WITHOUT dedup — use `union` for that).
 * `coalesce` seeds a missing (`NONE`) array: `SET tags = (tags ?? $c) + [$p]`. With `when`, the whole
 * effect is the `THEN` branch of `SET tags = IF … END`.
 */
export type Append<E = unknown> = {
  readonly append: E | readonly E[] | Surql
  /** The default array when the field is `NONE` — `f ?? $c` / `(f ?? $c) + [$p]`. */
  readonly coalesce?: E | readonly E[] | Surql
} & AdjustmentModifiers

/** `tags: { remove: "old" }` — `SET tags -= $p` (removes EVERY occurrence); with `when`, `IF … END`. */
export type Remove<E = unknown> = {
  /** `remove` doesn't seed a missing array — encoded so the union can't swallow it structurally. */
  readonly coalesce?: never
  readonly remove: E | Surql
} & AdjustmentModifiers

/**
 * `tags: { union: ["a"] }` — `SET tags = array::union(tags, $p)` (the DEDUPING merge).
 * `coalesce` seeds a missing array: `SET tags = array::union(tags ?? $c, $p)`.
 */
export type Union<E = unknown> = {
  /** The default array when the field is `NONE` — `array::union(f ?? $c, $p)`. */
  readonly coalesce?: readonly E[] | Surql
  readonly union: readonly E[] | Surql
} & AdjustmentModifiers

/** `tags: { at: { index: 0, value: "x" } }` — `SET tags[0] = $p`. */
export type At<E = unknown> = {
  readonly at: {
    readonly index: number
    readonly value: E | Surql
  }
  /** `at` targets one index, not an array to seed — encoded so the union can't swallow it. */
  readonly coalesce?: never
  /** `at` has no guarded branch — encoded alongside {@link when}. */
  readonly else?: never
  /** `at` has no field expression to guard — encoded so the union can't swallow `when` structurally. */
  readonly when?: never
}

/**
 * A server-side change of an array/set field. Each form is a single server-side read-modify-write
 * (so the field's UNIQUE index on the whole array maintains it by the database, not by a
 * read-then-write in the process) and the wrapper shape reservs it  like the numeric one.
 */
export type ArrayAdjustment<E = unknown> = Append<E> | At<E> | Remove<E> | Union<E>

/** How a write hands its result back. `after` is the default where the server supports it. */
export type WriteReturn = "after" | "before" | "diff" | "none"

/** How `update` rewrites the record. */
export type UpdateMode = "content" | "merge" | "patch" | "replace" | "set"

/** One JSON Patch operation (`UPDATE … PATCH $ops`). */
export type PatchOp = {
  /** The source path for `move`/`copy`. */
  readonly from?: string
  readonly op: "add" | "copy" | "move" | "remove" | "replace" | "test"
  readonly path: string
  /** The value for `add`/`replace`/`test`. */
  readonly value?: unknown
}

/** Metadata every write carries for hooks/plugins (consumed in M6). */
export type WriteMeta = {
  /** Per-call namespace/database override (`context: { database: "analytics" }`). */
  readonly context?: CallContext
  /** Hook/plugin metadata (consumed in M6). */
  readonly meta?: Record<string, unknown>
  /** Client-side deadline (ms); not the SurrealQL `TIMEOUT` clause. */
  readonly requestTimeout?: number
  /** Replay a retryable failure (single statement or transaction only). */
  readonly retry?: RetryOptions
  /** Abandon the wait when this signal aborts. */
  readonly signal?: AbortSignal
  /** Opt out of PLUGIN validation for this call (codec checks still run). */
  readonly validated?: boolean
}

// --- results -------------------------------------------------------------------------------------

/** The `return` a write resolved to (`after` when absent). */
type ReturnOf<A> = A extends { return: infer R } ? R : "after"

/**
 * The row type a write resolves to — the args literal drives it  like reads: `select` →
 * the projected shape, `omit` → the row minus keys, neither → the whole `App<TD>`. The server
 * projects when it can (`RETURN <projection>`); the BEFORE state, `delete`, `upsertDelta`, OMIT
 * and the `create.relate` sugar project them client-side after decoding.
 */
export type WriteResultOf<TD extends AnyTableDef, A, S = SchemaInput> = ResultOf<TD, A, S>

/** What `create` resolves to (the record did not exist before — `before` is always `null`). */
export type CreatedResult<TD extends AnyTableDef, A, S = SchemaInput> =
  ReturnOf<A> extends "before" | "none"
    ? Promise<null>
    : ReturnOf<A> extends "diff"
      ? Promise<unknown[]>
      : Promise<WriteResultOf<TD, A, S>>

/**
 * What `insert`/`upsert` resolve to. `RETURN BEFORE` exposes the PREVIOUS row on a conflict
 * (live-verified on 3.2.4) and `null` when the target was newly created. A STRICT `upsert` (its
 * default) rejects `ResultNotFound` when the target matches nothing — it never resolves the
 * contract-breaking `null`; a target-less `upsert` is a plain create, and a create filtered by a
 * permission/scope rejects the same way.
 */
export type WrittenResult<TD extends AnyTableDef, A, S = SchemaInput> =
  ReturnOf<A> extends "none"
    ? Promise<null>
    : ReturnOf<A> extends "diff"
      ? Promise<unknown[]>
      : ReturnOf<A> extends "before"
        ? Promise<null | WriteResultOf<TD, A, S>>
        : Promise<WriteResultOf<TD, A, S>>

/** What `update`/`patch` resolve to (the target may not exist). */
export type UpdatedResult<TD extends AnyTableDef, A, S = SchemaInput> =
  ReturnOf<A> extends "none"
    ? Promise<null>
    : ReturnOf<A> extends "diff"
      ? Promise<unknown[]>
      : ThrowingResult<WriteResultOf<TD, A, S>>

/** What `delete` resolves to (`return` is `before` | `none`). */
export type DeletedResult<TD extends AnyTableDef, A, S = SchemaInput> =
  ReturnOf<A> extends "none" ? Promise<null> : ThrowingResult<WriteResultOf<TD, A, S>>

/** What a batch write resolves to — a patch list for `diff`, the envelope otherwise. */
export type BatchWriteResult<TD extends AnyTableDef, A = unknown, S = SchemaInput> =
  ReturnOf<A> extends "diff" ? Promise<unknown[]> : Promise<BatchResult<WriteResultOf<TD, A, S>>>

// --- projections on the returned rows ------------------------------------------------------------

/**
 * The `select`/`omit` a write accepts for its returned rows — the SAME projection surface as reads
 * (`select: { id: true, name: true, city: "address.city" }`, expressions, `*`, `omit`). The server
 * carries it in the `RETURN` clause when possible; the BEFORE state, `delete`, `upsertDelta`, OMIT
 * and `create.relate` decod them whole and projected client-side (expression entries reject them
 * there —  the server can compute them).
 */
export type WriteProjection<TD extends AnyTableDef> = {
  /** Remove top-level fields from the returned record(s) (client-side; `RETURN … OMIT` is a parse error). */
  readonly omit?: readonly (keyof App<TD> & string)[]
  /** Project the returned record(s) (`select` parity with reads). */
  readonly select?: SelectArg<TD>
}

// --- create --------------------------------------------------------------------------------------

/** `create.relate` — extra edges created in the same round-trip as the row (`to: "$self"`). */
export type CreateRelateArg<TD extends AnyTableDef = AnyTableDef> = {
  /** Edge payload (`SET f = $p, …`), codec-validated against the edge's schema when resolvable. */
  readonly data?: UpdateData<TD>
  /** The edge table key, physical name, or the `RelationDef` itself. */
  readonly edge: AnyRelationDef | string
  readonly from: EndpointInput
  /** The target endpoint, or `"$self"` for the record created. */
  readonly to: EndpointInput
}

/** A `create` payload without `relate` — every `return` the server supports. */
export type CreatePlainArgs<TD extends AnyTableDef> = {
  data: CreateData<TD>
  /** `CREATE t` — one object back instead of an array. */
  readonly only?: boolean
  readonly relate?: undefined
  readonly return?: WriteReturn
} & WriteMeta &
  WriteProjection<TD>

/** A `create` payload with `relate` sugar — the batch can't express `RETURN DIFF`. */
export type CreateRelateArgs<TD extends AnyTableDef> = {
  data: CreateData<TD>
  /** `CREATE t` — one object back instead of an array. */
  readonly only?: boolean
  /** Edges to create in the same round-trip (`LET $created = (CREATE …); RELATE …`). */
  readonly relate: readonly CreateRelateArg[]
  readonly return?: "after" | "before" | "none"
} & WriteMeta &
  WriteProjection<TD>

/** A `create` payload: the data, plus optional `relate` sugar and RETURN control. */
export type CreateArgs<TD extends AnyTableDef> = CreatePlainArgs<TD> | CreateRelateArgs<TD>

/** `createMany` — one `CREATE` per row in ONE round-trip (implicit transaction). */
export type CreateManyArgs<TD extends AnyTableDef> = {
  data: readonly CreateData<TD>[]
  readonly return?: WriteReturn
  /**
   * Skip rows whose explicit `id` already exists (one `INSERT IGNORE` per row). Every item must
   * carry an `id` — for id-less rows use `insertMany({ onDuplicate: 'ignore' })` instead.
   */
  readonly skipDuplicates?: boolean
} & WriteMeta &
  WriteProjection<TD>

/** What `onDuplicate` accepts in `insert`/`insertMany`. */
export type OnDuplicate<TD extends AnyTableDef> = "ignore" | "update" | UpdateData<TD>

// --- insert --------------------------------------------------------------------------------------

/** `insert` — one row, keeping the payload's ids. */
export type InsertArgs<TD extends AnyTableDef> = {
  data: CreateData<TD>
  /** `ignore` → `INSERT IGNORE`; `update` → `ON DUPLICATE KEY UPDATE` from the payload; a map for explicit expressions. */
  readonly onDuplicate?: OnDuplicate<TD>
  readonly return?: WriteReturn
} & WriteMeta &
  WriteProjection<TD>

/** `insertMany` — an array payload in a SINGLE statement (implicit transaction not needed). */
export type InsertManyArgs<TD extends AnyTableDef> = {
  data: readonly CreateData<TD>[]
  readonly onDuplicate?: OnDuplicate<TD>
  readonly return?: WriteReturn
} & WriteMeta &
  WriteProjection<TD>

// --- update --------------------------------------------------------------------------------------

/** The clauses shared by every update-shaped op. */
export type UpdateClauses<TD extends AnyTableDef = AnyTableDef> = {
  /** `merge` (default) | `set` | `content` | `replace` | `patch`. */
  readonly mode?: UpdateMode
  /** JSON Patch ops (required when `mode: 'patch'`, and `patch()` needs them directly). */
  readonly patches?: readonly PatchOp[]
  readonly return?: WriteReturn
  /** Number = milliseconds; string = a SurrealQL duration (`'10s'`, `'500ms'`). */
  readonly timeout?: number | string
  /** Fields to remove (`UNSET a, b`); with `data` it becomes a second statement in the same round-trip. */
  readonly unset?: readonly string[]
} & WriteMeta &
  WriteProjection<TD>

/** `update` — targets the id or a single-field UNIQUE index (a miss resolves `null`). */
export type UpdateArgs<TD extends AnyTableDef, S = SchemaInput> = {
  data?: UpdateData<TD>
  /** `UPDATE t:id …` — one object back (id targets ). */
  readonly only?: boolean
  where: WhereInput<TD, S>
} & UpdateClauses<TD>

/** `updateMany` — every matching row (no `where` = the whole table; `rules` guards land in M6). */
export type UpdateManyArgs<TD extends AnyTableDef, S = SchemaInput> = {
  data?: UpdateData<TD>
  where?: WhereInput<TD, S>
} & UpdateClauses<TD>

/** `patch` — JSON Patch by unique target. */
export type PatchArgs<TD extends AnyTableDef, S = SchemaInput> = {
  readonly only?: boolean
  patches: readonly PatchOp[]
  readonly return?: WriteReturn
  readonly timeout?: number | string
  where: WhereInput<TD, S>
} & WriteMeta &
  WriteProjection<TD>

// --- upsert --------------------------------------------------------------------------------------

/** `upsert` — by default a STRICT update by id, a single-field UNIQUE index or an inferred
 *  `data.id`; `onMissing: "create"` restores create-or-update. With NO target at all the call is
 *  a plain `CREATE` (mirroring `create()`). */
export type UpsertArgs<TD extends AnyTableDef, S = SchemaInput> = {
  /** The create branch (with `update`; distinct payloads compile `INSERT … ON DUPLICATE …`).
   *  Requires `onMissing: "create"`. */
  create?: CreateData<TD>
  /**
   * One payload for both branches (`UPSERT t:id MERGE $p` / `UPSERT t MERGE $p WHERE uniq = $v`) —
   * or the record to CREATE when the call is target-less. Partial patches allow them (the merge
   * path); the codec enforces required fields when the create branch runs.
   */
  data?: CreateData<TD> | UpdateData<TD>
  /** How the update branch rewrites (`merge` default). A target-less call is a plain create, so
   *  an explicit `mode` there rejects it (it would have nothing to rewrite). `patch` rewrites an
   *  EXISTING unique target with JSON Patch ops (strict upsert only). */
  readonly mode?: UpdateMode
  /** `UPSERT t:id …`, or `CREATE …` on a target-less call. */
  readonly only?: boolean
  /**
   * What to do when the target matches nothing:
   * - `"throw"` (default) — STRICT update: reject with `ResultNotFound`, never create. Requires
   *   an inferable target (`where`, or `data.id`); explicit `"throw"` on a target-less call is
   *   rejected (there is nothing to miss).
   * - `"create"` — true upsert semantics (create the record when the target is absent).
   */
  readonly onMissing?: "create" | "throw"
  /** JSON Patch operations — required when `mode: "patch"`. */
  readonly patches?: readonly PatchOp[]
  readonly return?: WriteReturn
  readonly timeout?: number | string
  /** The update branch (with `create`). Requires `onMissing: "create"`. */
  update?: UpdateData<TD>
  /**
   * The target: `{ id }` or a single-field UNIQUE index (same rules as `upsertDelta`). Omit it to
   * infer the target from `data.id`, or to CREATE when neither is present (a generated id per the
   * table's `idStrategy`).
   */
  where?: WhereInput<TD, S>
} & WriteMeta &
  WriteProjection<TD>

// --- upsertDelta ---------------------------------------------------------------------------------

/** One changed field of a row: the delta `upsertDelta` hands back. Keys chang them fields . */
export type FieldDelta<T> = {
  /** The resulting values of the changed fields (`undefined` = the field removs it). */
  readonly new: Partial<T>
  /** The previous values of the changed fields. */
  readonly old: Partial<T>
}

/** A changed field name, typed against the model (`keyof App<TD> & string`). */
export type DeltaKey<T> = keyof T & string

/**
 * `upsertDelta` — by default a STRICT update by id or a single-field UNIQUE index in ONE
 * round-trip, returning the resulting row, the previous row and the field-level delta of DECODED
 * app values. A targeted miss rejects `ResultNotFound`; `onMissing: "create"` restores
 * create-or-update (a target-less call is always a plain create).
 *
 * ```ts
 * const { record, created, before, delta, changed } = await client.users.upsertDelta({
 *   where: { id: "user:42" },
 *   data: { name: "Aeon" },
 * });
 * ```
 */
/** One atomic round-trip of per-row deltas (like `upsertDelta`, for many rows). */
export type UpsertDeltaManyArgs<TD extends AnyTableDef, S = SchemaInput> = WriteMeta & {
  /** One upsert-delta payload per row. */
  readonly data: readonly UpsertDeltaArgs<TD, S>["data"][]
  readonly onMissing?: "create" | "throw"
  readonly return?: WriteReturn
  readonly select?: SelectArg<TD>
}

export type UpsertDeltaArgs<TD extends AnyTableDef, S = SchemaInput> = {
  /** The create branch (with `update`; distinct payloads compile the LET/IF lowering). */
  create?: CreateData<TD>
  /** One payload for both branches; combine with `create` + `update` for distinct payloads. */
  data?: CreateData<TD> | UpdateData<TD>
  /** How the update branch rewrites (`merge` default). `patch` is not supported. */
  readonly mode?: Exclude<UpdateMode, "patch">
  /**
   * What to do when the target matches nothing:
   * - `"throw"` (default) — strict update: reject with `ResultNotFound`, never create.
   *   Requires an inferable target (`where`, or `data.id`).
   * - `"create"` — true upsert semantics (create the record).
   */
  readonly onMissing?: "create" | "throw"
  readonly timeout?: number | string
  /** The update branch (with `create`). */
  update?: UpdateData<TD>
  /**
   * The target: `{ id }` or a single-field UNIQUE index (same rules as `upsert`). Omit it to get
   * a plain create (a generated id per the table's `idStrategy`), or let `data.id` infer it.
   */
  where?: WhereInput<TD, S>
} & WriteMeta &
  WriteProjection<TD>

/**
 * What `upsertDelta` resolves to. `created` discriminates the branches, so `before`/`delta` narrow
 * automatically: a create has no previous state (`before: null`, `delta: null`, `changed: []`).
 * A `select`/`omit` shapes `record`/`before` (and  `delta`/`changed`, which  cover the
 * projected fields).
 */
export type UpsertDeltaResult<TD extends AnyTableDef, A = unknown, S = SchemaInput> =
  | {
      /** Always `null` on create — there was no previous state. */
      readonly before: null
      /** Always empty on create. */
      readonly changed: readonly []
      /** `true` when the target did not exist and the create branch ran. */
      readonly created: true
      /** Always `null` on create. */
      readonly delta: null
      /** The row AFTER the write, codec-decoded (same shape every other write returns). */
      readonly record: SafeWriteResult<TD, A, S>
    }
  | {
      /** The row BEFORE the update, codec-decoded. */
      readonly before: SafeWriteResult<TD, A, S>
      /** Names of the changed fields, in stable order; `[]` when nothing changed. */
      readonly changed: readonly DeltaKey<SafeWriteResult<TD, A, S>>[]
      readonly created: false
      /** `null` when the update changed nothing. Keys are `changed`. */
      readonly delta: FieldDelta<SafeWriteResult<TD, A, S>> | null
      readonly record: SafeWriteResult<TD, A, S>
    }

/**
 * The decoded app row of a table def. `AnyTableDef` (`TableDef<string, any>`) resolves `App<TD>` to
 * `any`, which makes `.record.balance`  `any` in a generic helper; this keeps a fixed
 * `Record<string, unknown>` floor instead. Concrete table defs unchang them.
 */
export type RowOf<TD> =
  App<TD> extends infer R ? (unknown extends R ? Record<string, unknown> : R) : never

// `IsAny` probe for a RESULT type (not a table def): `any` is the thing that makes
// `record.balance` unsafe; every concrete projected shape passes through unchanged.
type IsAny<T> = 0 extends 1 & T ? true : false
type SafeWriteResult<TD extends AnyTableDef, A, S> =
  IsAny<WriteResultOf<TD, A, S>> extends true ? Record<string, unknown> : WriteResultOf<TD, A, S>

/** Resolve a write delegate method's result for concrete args (`ReturnType` loses the args literal). */
export type InferWriteResult<D, A> = D extends (args: A, ...rest: never[]) => infer R
  ? Awaited<R>
  : never

/** `upsertDelta` result for a schema key and an args literal — spell it out instead of casting. */
export type UpsertDeltaFor<
  S,
  K extends ModelKeys<S>,
  A = UpsertDeltaArgs<TableAt<S, K & keyof EntriesOf<S>>, S>,
> = UpsertDeltaResult<TableAt<S, K & keyof EntriesOf<S>>, A, S>

/** `upsertMany` — with ids, one `INSERT … ON DUPLICATE`; without, `conflict` resolves each row. */
export type UpsertManyArgs<TD extends AnyTableDef> = {
  /**
   * The single-field UNIQUE index that resolves rows without an `id` (required then) — validated
   * against the schema (`UniqueTargetRequired`), never a plain column.
   */
  readonly conflict?: keyof App<TD> & string
  data: readonly CreateData<TD>[]
  readonly return?: WriteReturn
  /** `all` (default) updates every payload field; a map updates explicit fields/expressions. */
  readonly update?: "all" | UpdateData<TD>
} & WriteMeta &
  WriteProjection<TD>

// --- delete --------------------------------------------------------------------------------------

/** `delete` — id or single-field UNIQUE target; `before` (default) or `none`. */
export type DeleteArgs<TD extends AnyTableDef, S = SchemaInput> = {
  readonly return?: "before" | "none"
  readonly timeout?: number | string
  where: WhereInput<TD, S>
} & WriteMeta &
  WriteProjection<TD>

/** `deleteMany` — every matching row; without `where`, `all: true` requires it. */
export type DeleteManyArgs<TD extends AnyTableDef, S = SchemaInput> = {
  /** Confirm a whole-table delete (no `where`). */
  readonly all?: boolean
  readonly return?: "before" | "none"
  readonly timeout?: number | string
  where?: WhereInput<TD, S>
} & WriteMeta

// --- updateEach ----------------------------------------------------------------------------------

/** One `updateEach` item: the matching key (`by`, required by type) plus the fields to apply. */
export type UpdateEachItem<
  TD extends AnyTableDef,
  By extends keyof App<TD> & string = "id",
> = UpdateData<TD> & {
  readonly [K in By]-?: K extends "id" ? RecordIdInput : RecordIdInputs<App<TD>[K]>
}

/** `updateEach` — one `UPDATE … WHERE by = $item.by` statement per item (ONE round-trip). */
export type UpdateEachArgs<TD extends AnyTableDef, By extends keyof App<TD> & string = "id"> = {
  /** The matching field (default `id`). Every item must carry it; duplicates reject them. */
  readonly by?: By
  data: readonly UpdateEachItem<TD, By>[]
  /** `merge` (default) | `set` | `content` | `patch`. */
  readonly mode?: Exclude<UpdateMode, "replace">
  /** `return` (default) puts misses in `skipped`; `throw` raises `ResultNotFound`. */
  readonly onEmpty?: "return" | "throw"
  /** Per-item JSON Patch ops (required when `mode: 'patch'`). */
  readonly patches?: readonly (readonly PatchOp[])[]
  readonly return?: "after" | "none"
  readonly timeout?: number | string
} & WriteMeta &
  WriteProjection<TD>

// --- relate --------------------------------------------------------------------------------------

/** A RELATE endpoint: a record id string / `RecordId`, or a `surql` expression. */
export type EndpointInput = string | Surql | Surql<[unknown]> | { toString(): string }

/** `relate` on an edge delegate — `RELATE from->edge->to`. */
export type RelateArgs<TD extends AnyTableDef> = {
  /** Edge payload (`SET f = $p, …`). */
  readonly data?: UpdateData<TD>
  from: EndpointInput
  /** A named edge id (`RELATE a->edge:named->b`). */
  readonly id?: string
  readonly return?: WriteReturn
  to: EndpointInput
} & WriteMeta &
  WriteProjection<TD>

/** `relateMany` — one `RELATE` per item in ONE round-trip (implicit transaction). */
export type RelateManyArgs<TD extends AnyTableDef> = {
  /** Every statement returns its created edge — per-item `return`/`select` are not part of the surface. */
  data: readonly Omit<RelateArgs<TD>, "omit" | "return" | "select">[]
} & WriteMeta &
  WriteProjection<TD>

/** `unrelate` — delete the edges between two endpoints. */
export type UnrelateArgs<_TD extends AnyTableDef = AnyTableDef> = {
  from: EndpointInput
  readonly timeout?: number | string
  to: EndpointInput
} & WriteMeta

/** `unrelateMany` — delete edges by filter (no `where` requires `all: true`). */
export type UnrelateManyArgs<TD extends AnyTableDef, S = SchemaInput> = {
  readonly all?: boolean
  readonly timeout?: number | string
  where?: WhereInput<TD, S>
} & WriteMeta
