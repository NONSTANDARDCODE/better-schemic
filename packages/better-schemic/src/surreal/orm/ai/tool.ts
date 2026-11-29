/* eslint-disable @typescript-eslint/no-magic-numbers, @typescript-eslint/no-redundant-type-constituents, functional/no-loop-statements, unicorn/no-nested-ternary, unicorn/numeric-separators-style, unicorn/prefer-code-point, write-good-comments/write-good-comments -- The FNV-1a constants are intentionally written as decimal literals. */
/**
 * `ai.tool()` / `ai.registry()` — tools derived from a procedure's schemic. The zod schema is the
 * single source for the model-facing JSON Schema, runtime validation, wire format and structured
 * errors; nothing about parameters is written twice.
 */
import { z } from "zod"

import type { AiCatalog, AiRegistry, AiTool, AiToolOptions, AiToolResult, Procedure } from "./types"

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/u

/** Declare a procedure once — the schemic describes both the tool and the runner's input. */
export function defineProcedure<I extends z.ZodType>(spec: Procedure<I>): Procedure<I> {
  if (!NAME.test(spec.name)) throw new Error(`ai.tool: invalid procedure name "${spec.name}".`)
  if (typeof spec.run !== "function")
    throw new Error(`ai.tool: "${spec.name}" needs a run function.`)
  return spec
}

function idempotencyKey(name: string, args: unknown): string {
  const text = `${name}:${JSON.stringify(args ?? null)}`
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, "0")
}

/** The default tool description shape: what, canonical input, effect, and when NOT to use. */
function describeTool(procedure: Procedure, options: AiToolOptions): string {
  if (options.description !== undefined) return options.description
  if (procedure.description !== undefined) return procedure.description
  const input = Object.keys(z.toJSONSchema(procedure.input).properties ?? {})
  const effect =
    options.readOnly === true
      ? "Read-only."
      : options.undo
        ? "Undo is derived from the write spec."
        : "Writes data."
  return `${procedure.name}. Inputs: ${input.join(", ") || "none"}. ${effect}`
}

/** Convert one procedure into an OpenAI-compatible and MCP-compatible tool. */
export function createAiTool(procedure: Procedure, options: AiToolOptions = {}): AiTool {
  const inputSchema = z.toJSONSchema(procedure.input, { target: "draft-2020-12" }) as Record<
    string,
    unknown
  >
  const outputSchema =
    procedure.output === undefined
      ? undefined
      : (z.toJSONSchema(procedure.output, { target: "draft-2020-12" }) as Record<string, unknown>)
  const description = describeTool(procedure, options)
  const name = procedure.name
  const annotations = {
    destructive: options.destructive === true,
    readOnly: options.readOnly === true,
  }
  const key = options.idempotency === false ? "" : idempotencyKey(name, {})

  return {
    annotations,
    description,
    idempotency: options.idempotency ?? "key",
    inputSchema,
    mcp: () => ({
      annotations,
      description,
      inputSchema,
      ...(outputSchema === undefined ? {} : { outputSchema }),
      name,
    }),
    name,
    openai: () => ({
      function: { description, name, parameters: inputSchema },
      type: "function",
    }),
    ...(outputSchema === undefined ? {} : { outputSchema }),
    ...(options.undo === undefined ? {} : { undo: { via: options.undo.via.name } }),
    async run(args: unknown, ctx?: unknown): Promise<AiToolResult> {
      // Zod objects strip unknown keys, so a model can never smuggle an internal id through.
      const parsed = procedure.input.safeParse(args)
      if (!parsed.success) {
        return {
          code: "validation",
          issues: parsed.error.issues.map((issue) => ({
            message: issue.message,
            path: issue.path.join("."),
          })),
          retryable: false,
        }
      }
      try {
        const value = await procedure.run(parsed.data, ctx)
        return {
          ...(key === "" ? {} : { idempotencyKey: idempotencyKey(name, parsed.data) }),
          structuredContent: value,
        }
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error)
        // A model-facing diagnostic never carries SQL, quoted literals or a stack trace.
        const message = raw
          .replaceAll(/'(?:[^'\\]|\\.)*'/gu, "[redacted]")
          .replaceAll(
            /\b(ALTER|CREATE|DELETE|DROP|FROM|INSERT|SELECT|UPDATE|WHERE)\b/giu,
            "[query]",
          )
        return {
          code: "tool-error",
          message: message.length > 200 ? `${message.slice(0, 200)}…` : message,
          retryable: options.retryable?.some((code) => message.includes(code)) ?? false,
        }
      }
    },
  }
}

/** Stable-order registry — names and order are part of the cached tool prefix. */
export function createAiRegistry(tools: readonly AiTool[]): AiRegistry {
  const seen = new Set<string>()
  tools.forEach((tool) => {
    if (seen.has(tool.name)) throw new Error(`ai.registry: duplicate tool name "${tool.name}".`)
    seen.add(tool.name)
  })
  return {
    async execute(name: string, args: unknown, ctx?: unknown): Promise<AiToolResult> {
      const tool = tools.find((candidate) => candidate.name === name)
      if (tool === undefined) return { code: "unknown-tool", retryable: false }
      return tool.run(args, ctx)
    },
    names: tools.map((tool) => tool.name),
    tools,
  }
}

/** Read-only catalog tools: the model asks for only the context it needs. */
export function createContextTools(catalog: AiCatalog): readonly AiTool[] {
  const text = z.object({
    query: z.string().optional().describe("Optional question for grounding examples."),
  })
  const tool = (
    name: string,
    description: string,
    run: (args: z.output<typeof text>) => Promise<unknown> | unknown,
  ): AiTool =>
    createAiTool(defineProcedure({ description, input: text, name, run: (input) => run(input) }), {
      readOnly: true,
    })

  return [
    tool("schema_context", "Read the authored schema, glossary and metrics.", () => catalog.system),
    tool("value_hints", "Read low-cardinality grounded values.", (input) =>
      catalog.dynamic({ query: input.query }),
    ),
    tool("example_context", "Read the closest stored examples for a question.", (input) =>
      catalog.dynamic({ query: input.query }),
    ),
  ]
}
