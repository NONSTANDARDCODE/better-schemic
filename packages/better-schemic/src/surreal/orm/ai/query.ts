/* eslint-disable functional/no-loop-statements, @typescript-eslint/no-magic-numbers, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/consistent-type-imports, unicorn/no-nested-ternary -- The AI surface compiles prompts at build time; hash/identifier loops, literal limits and telemetry contracts are part of the declared API. */
/**
 * `orm.ai.query()` — the whole text-to-SurQL pipeline inside the ORM: generate → static guard →
 * EXPLAIN → normalize LIMIT/TIMEOUT → execute → decode → classified retries. No step lives in the
 * application, and the raw SQL stays hidden unless the caller opts in.
 */
import type { DelegateContext } from "../delegate"
import { describeSchema } from "../describe"
import { execute } from "../execute"

import { durationMs, isRetryable } from "./policy"
import type { AiQueryOptions, AiQueryResult, AiTelemetryEvent } from "./types"

const FORBIDDEN =
  /\b(ALTER|BEGIN|CANCEL|CREATE|DEFINE|DELETE|FOR|IF|INSERT|KILL|LET|LIVE|REMOVE|RELATE|UPDATE|UPSERT)\b|\b(fn|http|sleep)::/iu

/** Strip comments and string literals before scanning identifiers. */
function mask(sql: string): string {
  return sql
    .replaceAll(/--[^\n]*/gu, " ")
    .replaceAll(/\/\*[\s\S]*?\*\//gu, " ")
    .replaceAll(/'(?:[^'\\]|\\.)*'/gu, "''")
    .replaceAll(/"(?:[^"\\]|\\.)*"/gu, '""')
}

/** Statement count after masking — a generated batch is never accepted. */
export function statementCount(sql: string): number {
  return mask(sql)
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "").length
}

/**
 * Static guard. Returns an error code (or undefined when safe); no DB round-trip, no regex written
 * by the application. `readOnly`, allowlist and capability checks all live here.
 */
export function validateGeneratedSql(
  sql: string,
  options: {
    readonly fields?: readonly string[]
    readonly readOnly?: boolean
    readonly tables?: readonly string[]
  },
): string | undefined {
  const bare = mask(sql).trim()
  if (statementCount(sql) !== 1) return "multi-statement"
  if (!/^SELECT\b/iu.test(bare)) return "not-select"
  if (options.readOnly !== false && FORBIDDEN.test(bare)) return "write-or-unsafe-call"
  if (/\bsleep\s*\(/iu.test(bare)) return "unsafe-call"

  const allowed = new Set<string>([
    ...(options.tables ?? []),
    ...(options.fields ?? []),
    // SELECT grammar — none of these is a schema identifier.
    "ASC",
    "AS",
    "BY",
    "DESC",
    "DISTINCT",
    "FALSE",
    "FROM",
    "GROUP",
    "LIMIT",
    "NONE",
    "NULL",
    "OFFSET",
    "ONLY",
    "ORDER",
    "SELECT",
    "START",
    "TIMEOUT",
    "TRUE",
    "VALUE",
    "WHERE",
    "WITH",
    "AND",
    "OR",
    "NOT",
    "IN",
    "CONTAINS",
    "CONTAINSALL",
    "CONTAINSANY",
    "OUTSIDE",
    "INSIDE",
    "LIKE",
    "MATCH",
    "math",
    "string",
    "array",
    "count",
    "sum",
    "avg",
    "min",
    "max",
  ])
  for (const token of bare.match(/\b[A-Za-z_][A-Za-z0-9_]*\b/gu) ?? [])
    if (!allowed.has(token)) return "unknown-field"

  return undefined
}

/** Remove model-chosen LIMIT/TIMEOUT and inject the policy's own values as SQL text. */
export function normalizeSql(
  sql: string,
  policy: { readonly limit?: number; readonly timeout?: string },
): string {
  const body = mask(sql)
  let out = sql
    .replaceAll(/\bLIMIT\s+\d+\b/giu, "")
    .replaceAll(/\bTIMEOUT\s+(?:"[^"]*"|[A-Za-z0-9_.]+)/giu, "")
    .replaceAll(/\s+/gu, " ")
    .trim()
  if (out.endsWith(";")) out = out.slice(0, -1)
  out = out.trim()
  // Keep the split identifier in the emitted text: SurrealDB needs `SPLIT <field>` in the SELECT.
  const split = /\bSPLIT\s+([A-Za-z_][A-Za-z0-9_]*)/iu.exec(body)
  if (split && !new RegExp(`\\bSPLIT\\s+${split[1]}\\b`, "iu").test(out))
    out = out.replace(/\s+FROM\b/iu, ` SPLIT ${split[1]} FROM`)

  return `${out} LIMIT ${policy.limit ?? 50} TIMEOUT ${policy.timeout ?? "2s"};`
}

/** Sanitized diagnostic sent back to the model — no SQL, no stack, no literal values. */
function diagnostic(
  code: string,
  message: string,
): {
  code: string
  hint: string
  message: string
  retryable: boolean
} {
  const hint =
    code === "unknown-field"
      ? "Use only fields listed in <schema> and the grounded values."
      : code === "parse"
        ? "Emit one valid SELECT statement and no prose."
        : "Retry with the same intent; keep the statement read-only."
  return { code, hint, message, retryable: code !== "permission" }
}

/** Build the runtime `orm.ai.query` closure. */
export function createAiQuery(
  ctx: DelegateContext,
  providerFromConfig?: import("./types").AiProvider,
) {
  return async (question: string, options: AiQueryOptions): Promise<AiQueryResult> => {
    const policy = options.policy ?? { readOnly: true }
    const provider = options.provider ?? providerFromConfig
    if (provider === undefined)
      throw new Error("ai.query: configure an AI provider on the ORM or pass one.")

    const telemetry = (event: AiTelemetryEvent): void => {
      try {
        options.telemetry?.(event)
      } catch {
        // A telemetry hook must never change the answer.
      }
    }
    const descriptors = describeSchema((options.catalog.schema ?? {}) as never)
    const tables = descriptors.tables as readonly {
      columns: readonly { name: string }[]
      name: string
    }[]
    const allowedTables = [...options.catalog.tables, ...tables.map((table) => table.name)]
    const allowedFields = tables.flatMap((table) => table.columns.map((column) => column.name))

    let lastCode = "parse"
    const attempts = policy.retries?.attempts ?? 1
    for (let attempt = 1; attempt <= attempts; attempt++) {
      let started = performance.now()
      let messages = await options.catalog.messages(question)
      if (attempt > 1) {
        messages = [
          ...messages.slice(0, -1),
          {
            content: `Previous attempt failed: ${JSON.stringify(diagnostic(lastCode, lastCode))}`,
            role: "user",
          },
          ...messages.slice(-1),
        ]
        telemetry({ attempt, durationMs: 0, ok: true, step: "reprompt" })
      }

      let generated: string
      try {
        generated = await provider.generate(
          messages,
          options.signal === undefined ? {} : { signal: options.signal },
        )
      } catch {
        lastCode = "provider-5xx"
        telemetry({
          attempt,
          code: lastCode,
          durationMs: performance.now() - started,
          ok: false,
          step: "generate",
        })
        if (attempt < attempts && isRetryable(policy, lastCode)) {
          await sleep(durationMs(policy.backoff?.steps?.[attempt - 1]))
          continue
        }
        throw normalizedFailure(lastCode)
      }
      telemetry({ attempt, durationMs: performance.now() - started, ok: true, step: "generate" })

      const guard = validateGeneratedSql(generated, {
        fields: allowedFields,
        readOnly: policy.readOnly,
        tables: allowedTables,
      })
      if (guard !== undefined) {
        lastCode = guard
        telemetry({ attempt, code: guard, durationMs: 0, ok: false, step: "validate" })
        if (attempt < attempts && isRetryable(policy, guard)) continue
        throw normalizedFailure(guard)
      }

      started = performance.now()
      const sql = normalizeSql(generated, policy)
      let plan: unknown
      try {
        const out = await execute(ctx.conn, {
          operation: "ai.query",
          statements: [{ sql: `EXPLAIN ${sql}` }],
          table: allowedTables[0],
        })
        plan = out.rows[0]
      } catch {
        lastCode = "parse"
        telemetry({
          attempt,
          code: lastCode,
          durationMs: performance.now() - started,
          ok: false,
          step: "explain",
        })
        if (attempt < attempts && isRetryable(policy, lastCode)) continue
        throw normalizedFailure(lastCode)
      }
      telemetry({ attempt, durationMs: performance.now() - started, ok: true, step: "explain" })

      started = performance.now()
      try {
        const out = await execute(ctx.conn, {
          operation: "ai.query",
          statements: [{ sql }],
          table: allowedTables[0],
          ...(ctx.debug ? { debug: true } : {}),
        })
        telemetry({ attempt, durationMs: performance.now() - started, ok: true, step: "execute" })
        return {
          ...(options.includeQuery === true ? { query: sql } : {}),
          meta: {
            attempt,
            ...(plan === undefined ? {} : { explain: plan }),
            version: options.catalog.version,
          },
          rows: (out.rows[0] as readonly unknown[]) ?? [],
        }
      } catch {
        lastCode = "timeout"
        telemetry({
          attempt,
          code: lastCode,
          durationMs: performance.now() - started,
          ok: false,
          step: "execute",
        })
        if (attempt < attempts && isRetryable(policy, lastCode)) {
          await sleep(durationMs(policy.backoff?.steps?.[attempt - 1]))
          continue
        }
        throw normalizedFailure(lastCode)
      }
    }
    throw normalizedFailure(lastCode)
  }
}

function normalizedFailure(code: string): Error & { code: string } {
  const info = diagnostic(code, code)
  const error = new Error(`${info.message} ${info.hint}`) as Error & { code: string }
  error.code = code
  return error
}

const sleep = (ms: number): Promise<void> =>
  ms > 0
    ? new Promise((resolve) => {
        setTimeout(resolve, ms)
      })
    : Promise.resolve()
