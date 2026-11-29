/* eslint-disable @typescript-eslint/no-redundant-type-constituents, write-good-comments/write-good-comments -- The AI surface compiles prompts at build time; hash/identifier loops, literal limits and telemetry contracts are part of the declared API. */
/** Public types for the AI surface — provider-agnostic, no external SDK dependency. */
import type { z } from "zod"

import type { MetricDef } from "../semantic"

/** A chat message; the user question is ALWAYS the last one. */
export type AiMessage = {
  readonly content: string
  readonly role: "assistant" | "system" | "user"
}

/** The only external capability the ORM needs — inject any provider here. */
export type AiProvider = {
  generate(
    messages: readonly AiMessage[],
    options?: { readonly signal?: AbortSignal },
  ): Promise<string>
}

/** Low-cardinality value grounding / example retrieval. */
export type AiCatalogOptions = {
  readonly examples?: {
    readonly embed?: (text: string) => Promise<readonly number[]> | readonly number[]
    readonly items?: readonly { readonly embedding?: readonly number[]; readonly text: string }[]
    readonly limit?: number
  }
  /** Allowlist of schema keys (default: all tables). */
  readonly expose?: readonly string[]
  readonly glossary?: Readonly<
    Record<string, { definition: string; metric?: string; synonyms?: readonly string[] }>
  >
  /** Metrics validated with `lineage()` when the catalog is built. */
  readonly metrics?: readonly MetricDef[]
  /** `"fromEnum"` derives the values from a literal-union field; an array pins them. */
  readonly values?: Readonly<Record<string, "fromEnum" | readonly (boolean | number | string)[]>>
}

/** A built, cacheable catalog. `system` never depends on a request. */
export type AiCatalog = {
  readonly dynamic: (input?: { readonly query?: string }) => Promise<string>
  readonly messages: (
    question: string,
    input?: { readonly query?: string },
  ) => Promise<readonly AiMessage[]>
  /** Internal: the authored schema, used for field allowlisting. Not part of the prompt. */
  readonly schema?: AiCatalogSchema
  readonly system: string
  readonly tables: readonly string[]
  /** Hash of the schema + declarations — a schema change invalidates the cache. */
  readonly version: string
}

/** Declarative execution policy — the ORM owns every guard it names. */
export type AiPolicy = {
  readonly allowedCapabilities?: readonly string[]
  readonly backoff?: {
    readonly kind?: "jitter" | "none"
    readonly respectRetryAfter?: boolean
    readonly steps?: readonly string[]
  }
  readonly limit?: number
  readonly readOnly?: boolean
  readonly readRole?: string
  readonly retries?: {
    readonly attempts?: number
    readonly retryable?: readonly (
      "429" | "conflict" | "parse" | "permission" | "provider-5xx" | "timeout" | "unknown-field"
    )[]
  }
  readonly timeout?: string
}

/** One pipeline step, reported to `ai.telemetry` (a hook that never throws). */
export type AiTelemetryEvent = {
  readonly attempt: number
  readonly code?: string
  readonly durationMs: number
  readonly ok: boolean
  readonly step: "execute" | "explain" | "generate" | "normalize" | "reprompt" | "validate"
}

/** Result of `orm.ai.query()` — raw SQL stays hidden unless `includeQuery` is set. */
export type AiQueryResult = {
  readonly meta: { readonly attempt: number; readonly explain?: unknown; readonly version: string }
  readonly query?: string
  readonly rows: readonly unknown[]
}

export type AiQueryOptions = {
  readonly catalog: AiCatalog
  readonly includeQuery?: boolean
  readonly policy?: AiPolicy
  readonly provider?: AiProvider
  readonly signal?: AbortSignal
  readonly telemetry?: (event: AiTelemetryEvent) => void
}

/** A procedure: the schemic is the SINGLE source for the tool's schema and validation. */
export type Procedure<I extends z.ZodType = z.ZodType> = {
  readonly description?: string
  readonly input: I
  readonly name: string
  readonly output?: z.ZodType
  readonly run: (input: z.output<I>, ctx?: unknown) => Promise<unknown> | unknown
}

/** A normalized tool outcome — never throws, never leaks SQL or a stack. */
export type AiToolResult = {
  readonly code?: string
  readonly hint?: string
  readonly idempotencyKey?: string
  readonly issues?: readonly { readonly message: string; readonly path: string }[]
  readonly message?: string
  readonly retryable?: boolean
  readonly structuredContent?: unknown
}

export type AiToolOptions = {
  readonly description?: string
  readonly destructive?: boolean
  readonly idempotency?: "key" | false
  readonly readOnly?: boolean
  readonly retryable?: readonly string[]
  readonly undo?: { readonly via: Procedure }
}

/** A derived tool with OpenAI/MCP projections and a non-throwing runner. */
export type AiTool = {
  readonly annotations: { readonly destructive: boolean; readonly readOnly: boolean }
  readonly description: string
  readonly idempotency: "key" | false
  readonly inputSchema: Record<string, unknown>
  readonly mcp: () => Record<string, unknown>
  readonly name: string
  readonly openai: () => Record<string, unknown>
  readonly outputSchema?: Record<string, unknown>
  readonly run: (args: unknown, ctx?: unknown) => Promise<AiToolResult>
  readonly undo?: { readonly via: string }
}

/** Stable-order tool registry. */
export type AiRegistry = {
  readonly execute: (name: string, args: unknown, ctx?: unknown) => Promise<AiToolResult>
  readonly names: readonly string[]
  readonly tools: readonly AiTool[]
}

/** The client-level `ai` surface. */
export type AiSurface = {
  readonly context: (schema: AiCatalogSchema, options?: AiCatalogOptions) => AiCatalog
  readonly contextTools: (catalog: AiCatalog) => readonly AiTool[]
  readonly policy: (options?: AiPolicy) => AiPolicy
  readonly query: (question: string, options: AiQueryOptions) => Promise<AiQueryResult>
  readonly registry: (tools: readonly AiTool[]) => AiRegistry
  readonly tool: (procedure: Procedure, options?: AiToolOptions) => AiTool
}

/** Structural input for `ai.context` — the authored schema object (or `schema()` result). */
export type AiCatalogSchema = unknown
