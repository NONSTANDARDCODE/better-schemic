/* eslint-disable write-good-comments/write-good-comments, functional/no-loop-statements, @typescript-eslint/no-magic-numbers -- Retry re-runs the same script; comments record the SDK limitation that `.retry()` does not apply to `.responses()`. */
/**
 * The executor — the ONE place statements touch the connection. It turns a list of statements into a
 * single `conn.query(...)` round-trip, reads per-statement outcomes with `responses()` (which never
 * throws on a failed statement), and attributes the first failure to its statement.
 *
 * Atomicity (`transactional: true`, the default for batches): the statements wrapp them in a SQL
 * transaction (`BEGIN TRANSACTION; … COMMIT TRANSACTION;`). Live-probed on 3.2.0: a failing statement
 * ABORTS the transaction (`COMMIT` then returns "Cannot COMMIT: the transaction aborts it due to a
 * prior error") and nothing from the batch persists — so the wrapper is atomic in one round-trip.
 * Inside `client.transaction` the caller passes `inTransaction: true` and the wrapper skipps it
 * (the surrounding transaction already owns atomicity).
 *
 * Binds merg them across statements and must be UNIQUE: two statements reusing a name for different
 * values is a compiler bug, caught here as a `ParseError` instead of  binding the wrong data.
 */
import type { QueryResponse, Surreal } from "surrealdb"

import { contextPrefix } from "./context"
import { isOrmError, normalizeError, OrmError } from "./errors"
import { emitRoundTrip } from "./logger/emit"
import { type SqlPreview, type StatementResult, statementResult } from "./results"
import type { ResolvedContext } from "./types/context"
import type { LogPhase, QueryLogger } from "./types/logger"
import type { RetryOptions, RetryReason } from "./types/transaction"

/** Anything the executor can run statements on — the SDK `Surreal` or a `SurrealSession`. */
export type Queryable = Pick<Surreal, "query">

/** One statement of a batch. `vars` are that statement's binds (names must be unique in the batch). */
export type Statement = {
  /** The SurrealQL text (a trailing `;` adds it when missing). */
  readonly sql: string
  /** Binds used by this statement. */
  readonly vars?: Record<string, unknown>
}

/** Client-side controls shared by every executor round-trip (per call or a `withSignal` scope). */
export type ExecutionControls = {
  /** Client-side deadline in milliseconds (not the SurrealQL `TIMEOUT` clause). */
  readonly requestTimeout?: number
  /** Replay a retryable failure. Only safe for one statement or an explicit transaction. */
  readonly retry?: RetryOptions
  /** Abandon the wait when this signal aborts (the server is NOT told to stop). */
  readonly signal?: AbortSignal
}

/** Options for {@link execute}. */
export type ExecuteOptions = ExecutionControls & {
  /**
   * Scope this batch with `USE NS … DB …;` (context clones / per-call `context`). The prefix is a
   * control statement: it runs in the SAME round-trip and is never exposed as a result.
   */
  readonly context?: ResolvedContext
  /** Include the failing statement's `vars` in the error (client `debug: true`). */
  readonly debug?: boolean
  /** Named `$param` values supplied by a prepared statement (merged after the compiled binds). */
  readonly extraVars?: Record<string, unknown>
  /** The caller is inside `client.transaction` — skip the implicit wrapper. */
  readonly inTransaction?: boolean
  /** Query logger sink (absent = zero-overhead). */
  readonly logger?: QueryLogger
  /** Operation name attached to failures, e.g. `"createMany"`. */
  readonly operation?: string
  /** `"explain"` when the statements are `EXPLAIN` probes (log the plans, not a real run). */
  readonly phase?: LogPhase
  /** The statements to run, in order. */
  readonly statements: readonly Statement[]
  /** Table/edge name attached to failures. */
  readonly table?: string
  /** Throw the first statement failure (default). `false` returns every `StatementResult`. */
  readonly throwOnError?: boolean
  /** Wrap in `BEGIN/COMMIT TRANSACTION` unless already inside a transaction. Default `false`. */
  readonly transactional?: boolean
}

/** The outcome of one {@link execute} call. */
export type ExecuteResult<T = unknown> = {
  /** One result per USER statement, in order (control statements are not exposed). */
  readonly responses: readonly StatementResult<T>[]
  /** Convenience view: the successful results by statement index (`undefined` where one failed). */
  readonly rows: readonly (T | undefined)[]
  /** True when the executor wrapped the batch in a transaction. */
  readonly transactional: boolean
}

/** Ensure a statement ends with `;` (SurrealDB requires the separator in a batch). */
export const terminate = (sql: string): string => {
  const trimmed = sql.trim()
  return trimmed.endsWith(";") ? trimmed : `${trimmed};`
}

/**
 * The executor's statement list: semicolons added, optional `BEGIN/COMMIT` wrapper. Shared by
 * {@link execute} and {@link sqlPreview} so the preview can never drift from what actually runs.
 */
export function statementParts(
  statements: readonly Statement[],
  transactional = false,
  inTransaction = false,
): { readonly parts: readonly string[]; readonly wrapping: boolean } {
  const wrapping = transactional && !inTransaction
  const body = statements.map((statement) => terminate(statement.sql))
  return {
    parts: wrapping ? ["BEGIN TRANSACTION;", ...body, "COMMIT TRANSACTION;"] : body,
    wrapping,
  }
}

/**
 * Build the exact SurrealQL an operation would send, WITHOUT touching the connection. Reads use
 * `.toSQL()`; compile- previews (`delegate.$sql.<op>`) use the same helper for writes.
 */
export function sqlPreview(
  statements: readonly Statement[],
  options: {
    readonly context?: ResolvedContext
    readonly inTransaction?: boolean
    readonly operation: string
    readonly table: string
    readonly transactional?: boolean
  },
): SqlPreview {
  const { parts, wrapping } = statementParts(
    statements,
    options.transactional,
    options.inTransaction,
  )
  const prefix = contextPrefix(options.context)
  const body = parts.join("\n")
  return {
    driver: "surrealdb",
    operation: options.operation,
    script: prefix ? `${prefix}\n${body}` : body,
    statements: statements.map((statement) => ({
      sql: statement.sql,
      vars: statement.vars ?? {},
    })),
    table: options.table,
    transactional: wrapping,
  }
}

const sleep = (ms: number): Promise<void> =>
  ms > 0
    ? new Promise((resolve) => {
        setTimeout(resolve, ms)
      })
    : Promise.resolve()

/** Which normalized failures a query replay may retry. */
function shouldRetry(error: unknown, on: readonly RetryReason[]): boolean {
  if (!isOrmError(error)) return false
  return on.some((reason) => {
    if (reason === "writeConflict") return error.code === "WriteConflict"
    if (reason === "serializationFailure") return error.code === "SerializationFailure"
    return (
      error.code === "DatabaseError" &&
      /connection|socket|reconnect|disconnected|unavailable|network/iu.test(error.message)
    )
  })
}

/** The SDK query modifiers we apply before `.responses()` (signal works there; `.retry()` does not). */
type ModifiableQuery = {
  requestTimeout(milliseconds: number): ModifiableQuery
  responses(): Promise<QueryResponse[]>
  signal(signal: AbortSignal): ModifiableQuery
}

/** Options for {@link runScript}. */
export type RunScriptOptions = ExecutionControls & {
  /** Scope the script with `USE NS … DB …;` (a control statement, never a result). */
  readonly context?: ResolvedContext
  /** Include the script's `vars` in the error (client `debug: true`). */
  readonly debug?: boolean
  /** Named `$param` values supplied by a prepared statement. */
  readonly extraVars?: Record<string, unknown>
  /** The batch rode an open transaction (logging ). */
  readonly inTransaction?: boolean
  /** Query logger sink (absent = zero-overhead). */
  readonly logger?: QueryLogger
  /** Control responses at the HEAD of `raw` to skip when aligning {@link statements} (e.g. `BEGIN`). */
  readonly offset?: number
  /** Operation name attached to failures. */
  readonly operation?: string
  /** `"explain"` when the script is an `EXPLAIN` probe (auto-explain skips itself). */
  readonly phase?: LogPhase
  /** The user statements (in order) an `execute` batch compiled, for accurate logging. */
  readonly statements?: readonly Statement[]
  /** Table/edge name attached to failures. */
  readonly table?: string
  /** The batch wrapps it in `BEGIN/COMMIT TRANSACTION` (logging ). */
  readonly transactional?: boolean
  /** Binds for the script. */
  readonly vars?: Record<string, unknown>
}

/**
 * Run ONE script string and return the server's per-statement responses (the `USE` control
 * statement slics it off). This is the low-level primitive {@link execute} and the raw/admin
 * escape hatches share, so prefixing, transport-error normalization and offset handling live in
 *  one place. Unlike {@link execute}, the response count is NOT checked — a script may hold
 * any number of statements.
 */
export async function runScript(
  conn: Queryable,
  script: string,
  options: RunScriptOptions = {},
): Promise<readonly QueryResponse[]> {
  const prefix = contextPrefix(options.context)
  const full = prefix ? `${prefix}\n${script}` : script
  const logger = options.logger?.enabled ? options.logger : undefined
  const started = logger ? performance.now() : 0
  let raw: QueryResponse[]
  try {
    let query = conn.query(full, options.vars) as unknown as ModifiableQuery
    if (options.signal) query = query.signal(options.signal)
    if (options.requestTimeout !== undefined) query = query.requestTimeout(options.requestTimeout)
    raw = await query.responses()
  } catch (error) {
    // A transport/connection rejection (not a per-statement failure) — normalize with context.
    const normalized = normalizeError(error, {
      operation: options.operation,
      surql: full,
      table: options.table,
      vars: options.debug ? options.vars : undefined,
    })
    if (logger) {
      await emitRoundTrip(conn, {
        ...options,
        durationMs: performance.now() - started,
        error: normalized,
        logger,
        responses: [],
        script,
      })
    }
    throw normalized
  }
  const sliced = prefix ? raw.slice(1) : raw
  if (logger) {
    await emitRoundTrip(conn, {
      ...options,
      durationMs: performance.now() - started,
      logger,
      responses: sliced,
      script,
    })
  }
  return sliced
}

/** Merge every statement's binds, rejecting a name reused with a DIFFERENT value. */
function mergeVars(statements: readonly Statement[]): Record<string, unknown> {
  const merged: Record<string, unknown> = {}

  statements.entries().forEach(([i, statement]) => {
    Object.entries(statement.vars ?? {}).forEach(([name, value]) => {
      if (name in merged && !Object.is(merged[name], value)) {
        throw new OrmError(
          "ParseError",
          `duplicate bind "$${name}" used with different values (statement ${i}) — binds must be unique across a batch.`,
          { statementIndex: i, surql: statement.sql },
        )
      }
      merged[name] = value
    })
  })
  return merged
}

/**
 * Run statements in one round-trip and map the per-statement outcomes.
 *
 * ```ts
 * const { rows } = await execute(conn, {
 *   statements: [{ sql: "SELECT * FROM user", vars: { p0: true } }],
 *   operation: "findMany",
 * });
 * ```
 */
export async function execute<T = unknown>(
  conn: Queryable,
  options: ExecuteOptions,
): Promise<ExecuteResult<T>> {
  const { statements } = options
  if (statements.length === 0) return { responses: [], rows: [], transactional: false }

  const { parts, wrapping } = statementParts(
    statements,
    options.transactional,
    options.inTransaction,
  )
  // The wrapper flanks the batch, so each user statement sits at `offset + i`.
  const offset = wrapping ? 1 : 0
  const vars = mergeVars(statements)
  const script = parts.join("\n")

  const run = (): Promise<readonly QueryResponse[]> =>
    runScript(conn, script, {
      vars: options.extraVars ? { ...vars, ...options.extraVars } : vars,
      ...(options.context ? { context: options.context } : {}),
      ...(options.operation ? { operation: options.operation } : {}),
      ...(options.table ? { table: options.table } : {}),
      debug: options.debug === true,
      ...(options.logger ? { logger: options.logger } : {}),
      ...(options.phase ? { phase: options.phase } : {}),
      inTransaction: options.inTransaction === true,
      offset,
      statements,
      transactional: wrapping,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.requestTimeout === undefined ? {} : { requestTimeout: options.requestTimeout }),
    })

  const retry = options.retry
  const attempts = retry?.attempts ?? 1
  if (attempts > 1 && !wrapping && statements.length > 1 && !options.inTransaction) {
    throw new OrmError(
      "ValidationError",
      `${options.operation ?? "query"}: replaying more than one non-transactional statement is unsafe — use a transaction or a single statement.`,
      { operation: options.operation },
    )
  }
  let raw: readonly QueryResponse[]
  for (let attempt = 1; ; attempt++) {
    try {
      raw = await run()
      break
    } catch (error) {
      if (attempt >= attempts || !shouldRetry(error, retry?.on ?? ["writeConflict"])) throw error
      const failure = error instanceof Error ? error : new Error(String(error))
      const base =
        typeof retry?.delayMs === "function"
          ? retry.delayMs(attempt, failure)
          : (retry?.delayMs ?? 0)
      await sleep(retry?.jitter ? Math.round(base * (0.5 + Math.random())) : base)
    }
  }

  // The server answers every statement (control statements included); a mismatch is a protocol
  // surprise, surfaced with the script rather than mis-indexed.
  if (raw.length !== parts.length) {
    throw new OrmError(
      "DatabaseError",
      `expected ${parts.length} statement responses, got ${raw.length}.`,
      { operation: options.operation, surql: script, table: options.table },
    )
  }

  const responses = statements.map((statement, i) =>
    statementResult<T>(raw[offset + i] as QueryResponse<T>, {
      operation: options.operation,
      statementIndex: i,
      surql: statement.sql,
      table: options.table,
      vars: options.debug ? statement.vars : undefined,
    }),
  )

  if (options.throwOnError !== false) {
    // In an aborted transaction the server marks the OTHER statements as "not executed due to a
    // failed transaction" — including ones that ran BEFORE the failure. Those normalize to
    // `TransactionRollback`; the genuine cause (e.g. an AlreadyExists) is the failure to report.
    const failures = responses.map((r, i) => ({ i, r })).filter(({ r }) => r.status === "ERR")
    const primary =
      failures.find(({ r }) => r.error?.code !== "TransactionRollback") ?? failures.at(0)

    if (primary) {
      const error = primary.r.error
      if (error) throw error
    }
  }

  return {
    responses,
    rows: responses.map((r) => (r.status === "OK" ? r.result : undefined)),
    transactional: wrapping,
  }
}
