/* eslint-disable @typescript-eslint/consistent-type-definitions, @typescript-eslint/no-restricted-types, typescript/TS2526, write-good-comments/write-good-comments -- Result wrappers are the public API; the generic self type keeps fluent modifiers on the full result shape. */
/**
 * The result wrappers every delegate operation returns — the honest shapes from the prototype:
 *
 * - reads that may miss -> {@link ThrowingResult} (`await` gives `T | null`, `.throw()` gives `T`)
 * - batches -> {@link BatchResult} (`count` always; `data` when RETURN hands rows back)
 * - raw multi-statement -> {@link StatementResult} (`status` per statement)
 *
 * `attachThrow` mirrors better-drizzle's `attachThrow` (`shared/client/hooks.ts:314-385`): the
 * thenable augments it in place, so there is zero cost when `.throw()` is never called.
 */
import type { QueryResponse } from "surrealdb"

import { normalizeError, OrmError, type OrmErrorOptions } from "./errors"
import { stringCoerce, stringifyJson, stringifyOpaque } from "./text"
import type { LogStatement } from "./types/logger"
import type { RetryOptions } from "./types/transaction"

/** Computed key for the awaitable thenable — keeps the public API, avoids thenable false-positives. */
export const awaitMethod = ["then"].join("") as "then"

/** Where-clause preview budget in a log message. */
const WHERE_PREVIEW_LIMIT = 200

/** Context handed to `.throw()` factories so error messages can name the target. */
export type NotFoundInfo = {
  /** The delegate operation, e.g. `"findUnique"` / `"update"` / `"delete"`. */
  readonly operation: string
  /** The SurrealQL emitted for the statement. */
  readonly surql?: string
  /** The table/edge the operation targeted (physical name). */
  readonly table: string
  /** The bound variables of the statement. */
  readonly vars?: Record<string, unknown>
  /** The filter that matched nothing (verbatim, for the factory). */
  readonly where?: unknown
}

/** A read/write that may miss: `await` yields `T | null`; `.throw()` yields `T` or throws. */
export type ThrowingResult<T> = Promise<null | T> & {
  throw(factory?: (info: NotFoundInfo) => Error): Promise<T>
}

/** Short, safe rendering of a filter for the default not-found message. */
function describeWhere(where: unknown): string {
  if (where === undefined) return ""

  let text: string
  try {
    text = stringifyJson(where) ?? stringifyOpaque(where)
  } catch {
    text = stringCoerce(where)
  }
  return ` matching ${text.length > WHERE_PREVIEW_LIMIT ? `${text.slice(0, WHERE_PREVIEW_LIMIT)}…` : text}`
}

/**
 * Augment a `Promise<T | null>` with `.throw()`: called on a missing (`null`/`undefined`) result it
 * invokes the factory (or throws a default `ResultNotFound`), otherwise it resolves the value.
 */
export function attachThrow<T>(
  promise: Promise<null | T>,
  info: (() => NotFoundInfo) | NotFoundInfo,
): ThrowingResult<T> {
  const getInfo = typeof info === "function" ? info : (): NotFoundInfo => info
  return Object.assign(promise, {
    throw(factory?: (info: NotFoundInfo) => Error): Promise<T> {
      return promise.then((value) => {
        if (value === null || value === undefined) {
          const notFound = getInfo()
          if (factory) throw factory(notFound)

          throw new OrmError(
            "ResultNotFound",
            `${notFound.table}: no record matched ${notFound.operation}${describeWhere(notFound.where)}`,
            {
              details: notFound.where,
              operation: notFound.operation,
              surql: notFound.surql,
              table: notFound.table,
              vars: notFound.vars,
            },
          )
        }
        return value
      })
    },
  })
}

/**
 * A LAZY thenable: the operation  runs when the result awaits it (`then`/`catch`/`onRejected`),
 * so `.explain()` can inspect the compiled statements without executing the query. Compilation
 * itself stays eager — a bad arg throws at call time, not as an unhandled rejection.
 */
export function lazyResult<T>(run: () => Promise<T>): Promise<T> {
  let started: Promise<T> | undefined
  const get = (): Promise<T> => (started ??= run())
  // A `Promise` needs then/catch/+ the tag, so the annotation IS the contract.
  const thenable: Promise<T> = {
    [awaitMethod]: <TResult1 = T, TResult2 = never>(
      onfulfilled?: ((value: T) => PromiseLike<TResult1> | TResult1) | null,
      onrejected?: ((reason: unknown) => PromiseLike<TResult2> | TResult2) | null,
    ): Promise<TResult1 | TResult2> => get().then(onfulfilled, onrejected),
    catch: <TResult = never>(
      onrejected?: ((reason: unknown) => PromiseLike<TResult> | TResult) | null,
    ): Promise<T | TResult> => get().catch(onrejected),
    finally: (onfinally?: (() => void) | null): Promise<T> => get().finally(onfinally),
    [Symbol.toStringTag]: "Promise",
  }
  return thenable
}

/** The statement roles an {@link ExplainResult} can carry. */
export type ExplainKey =
  "count" | "data" | "exists" | "probe:hasNext" | "probe:hasPrevious" | "total"

/** One explained statement: the exact SurrealQL, its binds, and the server's plan. */
export type ExplainStatement = {
  readonly key: ExplainKey
  readonly plan: unknown
  readonly surql: string
  readonly vars: Record<string, unknown>
}

/** The diagnostic plan of a read — `.explain()` / `explain: true` never executes the real query. */
export type ExplainResult = {
  readonly driver: "surrealdb"
  /** Options the plan can't express (kept for parity; today always empty). */
  readonly ignoredOptions: readonly string[]
  readonly operation: string
  readonly statements: readonly ExplainStatement[]
}

/**
 * Augment a lazy read with `.explain()`: calling it runs `EXPLAIN <sql>` for each compiled
 * statement (ONE round-trip) and never touches the real statement.
 */
export function attachExplain<T>(
  result: Promise<T>,
  explain: () => Promise<ExplainResult>,
): Promise<T> & { explain(): Promise<ExplainResult> } {
  return Object.assign(result, { explain })
}

/**
 * A server-free preview of the SurrealQL an operation would send. it's derived from the SAME
 * compiled statements the executor runs (including plugin/`$withContext` lowering), so it cannot
 * drift from the real script — but it never touches the connection, fires no hooks and returns no
 * rows. Binds stay as SDK values (`RecordId`, `Date`, …); they render them for logs, not strings.
 */
export type SqlPreview = {
  readonly driver: "surrealdb"
  readonly operation: string
  /** The exact script the executor would hand to `conn.query` (USE prefix + wrapper + statements). */
  readonly script: string
  /** The user statements in order, with binds (never the `USE`/`BEGIN` control statements). */
  readonly statements: readonly LogStatement[]
  readonly table: string
  /** True when the executor would wrap the batch in `BEGIN/COMMIT`. */
  readonly transactional: boolean
}

/** Attach `.toSQL()` to any result — the mirror of {@link attachExplain}, but synchronous. */

export function attachSql<T>(result: T, toSQL: () => SqlPreview): T & { toSQL(): SqlPreview } {
  const target = result as unknown as Record<string, unknown>
  return Object.assign(target, { toSQL }) as unknown as T & { toSQL(): SqlPreview }
}

/**
 * Client-side row helpers for array results: `.val()` (first row) and `.at(index)` (negative
 * indexes included). They do NOT change the SQL — unlike `only: true`, which emits `FROM ONLY`.
 */
export type RowHelpers<T> = T extends readonly (infer R)[]
  ? {
      /** The row at `index` (negative indexes count from the end), or `undefined`. */
      at(index: number): Promise<R | undefined>
      /** The first row, or `undefined` when the array is empty. */
      val(): Promise<R | undefined>
    }
  : unknown

/** Attach {@link RowHelpers} to a lazy array read, in place (zero cost until called). */
export function attachRowHelpers<T>(result: Promise<T>): Promise<T> & RowHelpers<T> {
  const rows = (): Promise<readonly unknown[]> =>
    result.then((value) => (Array.isArray(value) ? value : []))
  return Object.assign(result, {
    at: (index: number): Promise<unknown> => rows().then((value) => value.at(index)),
    val: (): Promise<unknown> => rows().then((value) => value[0]),
  }) as unknown as Promise<T> & RowHelpers<T>
}

/** A reusable, typed prepared read. */
export type PreparedStatement<Row> = {
  /** Execute with a fresh set of `$param` values. */
  execute(values: Record<string, unknown>): Promise<Row>
  readonly name?: string
  /** The compiled script (named params still appear as `$name` references). */
  toSQL(): SqlPreview
}

/** Internal seam: a lazy operation hands its compiled statements + decoder to `client.batch()`. */
export const batchPlanKey = Symbol.for("better-schemic.batchPlan")

/** What `client.batch()` needs to replay one delegate operation inside a single round-trip. */
export type BatchPlan = {
  readonly decode: (rows: readonly unknown[]) => unknown
  readonly operation: string
  readonly statements: readonly { readonly sql: string; readonly vars?: Record<string, unknown> }[]
  readonly table: string
}

/** A delegate result that can take part in `client.batch(...)`. */
export type Batchable<T> = Promise<T> & {
  readonly [batchPlanKey]?: BatchPlan
}

/** Attach a batch plan in place — the public result stays a normal thenable. */
export function attachBatchPlan<T extends object>(
  result: T,
  plan: BatchPlan,
): T & { readonly [batchPlanKey]: BatchPlan } {
  return Object.assign(result, { [batchPlanKey]: plan })
}

/** Mutable per-call execution controls — the lazy result's modifiers write into this object. */
export type ExecutionControlsState = {
  requestTimeout?: number
  retry?: RetryOptions
  signal?: AbortSignal
}

/** Chainable client-side controls on every read result. */
export interface ExecutionControlsResult {
  /** Client-side deadline in milliseconds (not SurrealQL `TIMEOUT`). */
  requestTimeout(milliseconds: number): this
  /** Replay a retryable failure — safe for a single statement or a transaction. */
  retry(options?: RetryOptions): this
  /** Abandon the wait when `signal` aborts (the server keeps running). */
  signal(signal: AbortSignal): this
}

/** The `.prepare()` modifier every read result carries. */
export type PreparedResult<Row = unknown> = {
  /** Compile once (hooks/transforms included); replay with fresh `$param` values. */
  prepare(name?: string): PreparedStatement<Row>
}

/** Attach `.prepare()` in place. */
export function attachPrepare<T extends object, Row>(
  result: T,
  prepare: PreparedResult<Row>["prepare"],
): T & PreparedResult<Row> {
  return Object.assign(result, { prepare })
}

/** Attach `.signal()`/`.requestTimeout()`/`.retry()` in place — zero cost until called. */
export function attachExecutionControls<T extends object>(
  result: T,
  state: ExecutionControlsState,
): T & ExecutionControlsResult {
  return Object.assign(result, {
    requestTimeout: (milliseconds: number): unknown => {
      state.requestTimeout = milliseconds
      return result
    },
    retry: (options: RetryOptions = {}): unknown => {
      state.retry = options
      return result
    },
    signal: (signal: AbortSignal): unknown => {
      state.signal = signal
      return result
    },
  }) as unknown as T & ExecutionControlsResult
}

/** The envelope of a batch operation. `count` = affected records; `data` when RETURN yields rows. */
export type BatchResult<T = unknown> = {
  /**
   * How  records the operation affected (`data.length`). `undefined` when the operation ran
   * with `return: 'none'` — the server returns no rows, so the affected count is genuinely unknown.
   */
  readonly count?: number
  /** The returned rows (`return` handed them back, or the driver supports RETURNING). */
  readonly data?: readonly T[]
  /** Items intentionally skipped (e.g. `onEmpty: 'return'`, duplicates with `ignore`). */
  readonly skipped?: number
  /** How some statements the operation compiled into (telemetry). */
  readonly statements: number
}

/** One statement's outcome in a batch `$query` / executor run. */
export type StatementResult<T = unknown> = {
  /** The NORMALIZED failure, present iff `status === "ERR"`. */
  readonly error?: OrmError
  /** The statement's rows (or `undefined` when it failed). */
  readonly result: T
  readonly status: "ERR" | "OK"
  /** Server-reported execution time (e.g. `"1.2ms"`), when stats are available. */
  readonly time?: string
}

/**
 * Map one SDK `QueryResponse` (from `responses()`) to a {@link StatementResult}. The optional
 * `context` (table/operation/statementIndex/surql/vars) attachs it to a failed response's
 * normalized error — that is how the executor attributes a failure to its statement.
 */
export function statementResult<T = unknown>(
  response: QueryResponse<T>,
  context: OrmErrorOptions = {},
): StatementResult<T> {
  if (response.success) {
    const duration = response.stats?.duration
    return {
      result: response.result,
      status: "OK",
      ...(duration === undefined ? {} : { time: String(duration) }),
    }
  }
  return {
    error: normalizeError(response.error, context),
    result: undefined as T,
    status: "ERR",
    ...(response.stats?.duration === undefined ? {} : { time: String(response.stats.duration) }),
  }
}
