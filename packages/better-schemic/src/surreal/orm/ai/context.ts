/* eslint-disable @typescript-eslint/no-magic-numbers, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/prefer-optional-chain, functional/no-loop-statements, unicorn/no-array-callback-reference, unicorn/numeric-separators-style, unicorn/prefer-code-point, write-good-comments/write-good-comments -- The FNV-1a constants are intentionally written as decimal literals. */
/**
 * `ai.context()` — a cacheable, schema-derived context. One static prefix (schema + glossary +
 * metrics), one request-scoped message for grounded values/examples, and the question always LAST.
 */
import { describeSchema, type SchemaDescriptor } from "../describe"
import { lineage } from "../semantic"

import type { AiCatalog, AiCatalogOptions, AiCatalogSchema, AiMessage } from "./types"

/** FNV-1a — a deterministic, dependency-free version hash for the catalog. */
function hash(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, "0")
}

/** Strip DB-side security/config noise before anything reaches a model. */
const STRIP = new Set(["permissions", "access", "users", "functions", "events", "tokens"])

function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean)
  if (value === null || typeof value !== "object") return value
  const out: Record<string, unknown> = {}
  Object.entries(value as Record<string, unknown>).forEach(([key, entry]) => {
    if (STRIP.has(key)) return
    const next = clean(entry)
    if (next !== undefined) out[key] = next
  })
  return out
}

/** Literal-union values from a SurrealQL field type (`'a' | 'b'`). */
function enumValues(type: string): readonly (boolean | number | string)[] {
  const values = [...type.matchAll(/'([^']*)'|"([^"]*)"/gu)].map((match) => match[1] ?? match[2])
  if (values.length > 0) return values
  if (/\btrue\b/u.test(type) && /\bfalse\b/u.test(type)) return [true, false]
  return []
}

/** Render one table in the prompt — descriptions only, no SQL noise. */
function renderTable(table: SchemaDescriptor["tables"][number]): string {
  const lines = [
    `table ${table.key}${table.comment ? ` — ${table.comment}` : ""} [${table.schemafull ? "schemafull" : "schemaless"}]`,
  ]
  table.columns.forEach((column) => {
    lines.push(
      `  ${column.name}: ${column.type}${column.comment ? ` — ${column.comment}` : ""}${column.optional ? " (optional)" : ""}`,
    )
  })
  table.links.forEach((link) =>
    lines.push(`  link ${link.field} -> ${(link.targets ?? []).join("|")}`),
  )
  table.edges.forEach((edge) => lines.push(`  edge ${edge.key} (${edge.direction})`))
  if (table.uniqueFields.length > 0) lines.push(`  unique: ${table.uniqueFields.join(", ")}`)
  return lines.join("\n")
}

/** Build the static system prefix and the request-scoped dynamic message factory. */
export function createAiCatalog(
  schema: AiCatalogSchema,
  options: AiCatalogOptions = {},
): AiCatalog {
  const descriptor = describeSchema(schema as never)
  const expose = options.expose === undefined ? undefined : new Set(options.expose)
  const tables = descriptor.tables.filter((table) =>
    expose === undefined ? true : expose.has(table.key) || expose.has(table.name),
  )

  if (options.metrics !== undefined && options.metrics.length > 0)
    lineage(options.metrics, schema as never) // teaching error on an unknown field/table at BUILD time

  const glossary = Object.entries(options.glossary ?? {})
    .map(([key, term]) =>
      [
        `- ${key}: ${term.definition}`,
        ...(term.synonyms?.length ? [`  synonyms: ${term.synonyms.join(", ")}`] : []),
        ...(term.metric ? [`  metric: ${term.metric}`] : []),
      ].join("\n"),
    )
    .join("\n")

  const metrics = (options.metrics ?? [])
    .map((metric) => `- ${metric.key} (${metric.name}): ${metric.description ?? metric.measure.op}`)
    .join("\n")

  const schemaText = tables.map(renderTable).join("\n\n")
  const system = [
    "You answer questions about this SurrealDB schema. Generate ONE read-only SurrealQL SELECT.",
    "Never invent fields; use only the schema below and the grounded values provided separately.",
    "Do not emit LIMIT, TIMEOUT, fn::, http:: or sleep — the ORM enforces those itself.",
    "<schema>",
    JSON.stringify(clean(tables)),
    "</schema>",
    "<human_schema>",
    schemaText,
    "</human_schema>",
    glossary ? `<glossary>\n${glossary}\n</glossary>` : "",
    metrics ? `<metrics>\n${metrics}\n</metrics>` : "",
  ]
    .filter((part) => part !== "")
    .join("\n")

  const version = hash(system)

  const dynamic = async (input: { readonly query?: string } = {}): Promise<string> => {
    const values = Object.entries(options.values ?? {}).flatMap(([path, spec]) => {
      const [table, field] = path.split(".")
      const column = tables
        .find((candidate) => candidate.key === table || candidate.name === table)
        ?.columns.find((candidate) => candidate.name === field)
      const items =
        spec === "fromEnum" ? (column === undefined ? [] : enumValues(column.type)) : [...spec]
      return items.length === 0
        ? []
        : [`${path}: ${items.map((item) => JSON.stringify(item)).join(", ")}`]
    })

    const examples: string[] = []
    if (input.query !== undefined && options.examples?.embed !== undefined) {
      const q = await options.examples.embed(input.query)
      const items = options.examples.items ?? []
      const score = (embedding: readonly number[] | undefined): number => {
        if (embedding === undefined || embedding.length !== q.length)
          return Number.NEGATIVE_INFINITY
        return embedding.reduce((sum, value, index) => sum + value * (q[index] ?? 0), 0)
      }
      items
        .map((item) => ({ item, score: score(item.embedding) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, options.examples.limit ?? 3)
        .forEach(({ item }) => examples.push(`example: ${item.text}`))
    }

    return [`version: ${version}`, ...values, ...examples].join("\n")
  }

  const messages = async (
    question: string,
    input: { readonly query?: string } = {},
  ): Promise<readonly AiMessage[]> => [
    { content: system, role: "system" },
    { content: await dynamic(input), role: "system" },
    { content: question, role: "user" },
  ]

  return {
    dynamic,
    messages,
    schema,
    system,
    tables: tables.map((table) => table.name),
    version,
  }
}
