/* eslint-disable @typescript-eslint/explicit-function-return-type, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/no-magic-numbers, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/require-await, @typescript-eslint/await-thenable, perfectionist/sort-objects, unicorn/no-await-expression-member, unicorn/no-useless-undefined -- Async provider fixtures and awaited assertions are intentional. Bun's rejection matchers are awaitable at runtime despite their typed return values. */
/** AI API — description unification, catalog, policy, guarded query pipeline, tools and registry. */
import { describe, expect, test } from "bun:test"
import { z } from "zod"

import { emitField, emitTable } from "../../../src/surreal/ddl"
import {
  createAiCatalog,
  createAiPolicy,
  createAiRegistry,
  createAiTool,
  createContextTools,
  defineProcedure,
  normalizeSql,
  statementCount,
  validateGeneratedSql,
} from "../../../src/surreal/orm/ai"
import { orm } from "../../../src/surreal/orm/client"
import { describeSchema } from "../../../src/surreal/orm/describe"
import { defineGlossary, defineMetric } from "../../../src/surreal/orm/semantic"
import { s, table } from "../../../src/surreal/pure"
import { fakeConn, lines, ok } from "../orm-fixtures"

const Order = table("order", {
  status: s.string().describe("Estado do pedido. Apenas `paid` entra no faturamento."),
  state: z.enum(["pending", "paid", "cancelled"]),
  total: s.number().describe("Total já com desconto; some para faturamento."),
})
  .describe("Uma venda registrada.")
  .index("order_status", ["status"])
const Customer = table("customer", { name: s.string().describe("Nome do cliente.") })
const schema = { orders: Order, customers: Customer }

const provider = (sql: string) => ({
  generate: async () => sql,
})

describe(".describe() — one text, three destinations", () => {
  test("emits DDL COMMENT on the table and the field", () => {
    expect(emitTable(Order)).toContain('COMMENT "Uma venda registrada."')
    expect(emitField("status", "order", Order.fields.status)).toContain("COMMENT")
  })

  test("feeds describeSchema() and survives Zod wrappers", () => {
    const descriptor = describeSchema(schema)
    const tableDescriptor = descriptor.tables.find((entry) => entry.key === "orders")
    expect(tableDescriptor?.comment).toBe("Uma venda registrada.")
    expect(tableDescriptor?.columns.find((column) => column.name === "status")?.comment).toBe(
      "Estado do pedido. Apenas `paid` entra no faturamento.",
    )
    const optional = Order.fields.status.optional()
    expect((optional as unknown as { surreal: { comment?: string } }).surreal.comment).toBe(
      "Estado do pedido. Apenas `paid` entra no faturamento.",
    )
  })

  test("an explicit $comment() wins over .describe()", () => {
    const field = s.string().describe("app text").$comment("DDL text")
    expect((field as unknown as { surreal: { comment?: string } }).surreal.comment).toBe("DDL text")
  })

  test("no description emits no COMMENT", () => {
    expect(emitTable(table("bare", { x: s.string() }))).not.toContain("COMMENT")
  })
})

describe("ai.context()", () => {
  const catalog = createAiCatalog(schema, {
    expose: ["orders"],
    glossary: defineGlossary({
      faturamento: { definition: "Soma de order.total.", metric: "revenue", synonyms: ["receita"] },
    }),
    metrics: [
      defineMetric({ from: Order, key: "revenue", measure: { field: "total", op: "sum" } }),
    ],
    values: { "order.state": "fromEnum" },
    examples: {
      items: [{ text: "vendas pagas", embedding: [1, 0] }],
      embed: () => [1, 0],
    },
  })

  test("the cached prefix is identical for different questions", () => {
    expect(catalog.system).toContain("Uma venda registrada.")
    expect(catalog.system).toContain("faturamento")
    expect(catalog.system).toContain("revenue")
    expect(catalog.system).not.toContain("permissions")
    expect(catalog.tables).toEqual(["order"])
  })

  test("messages always put the question last; dynamic data stays out of the prefix", async () => {
    const first = await catalog.messages("Quanto faturei?", { query: "vendas pagas" })
    const second = await catalog.messages("Quantos pedidos?", { query: "vendas pagas" })
    expect(first).toHaveLength(3)
    expect(first[2]).toEqual({ content: "Quanto faturei?", role: "user" })
    expect(second[2]?.content).toBe("Quantos pedidos?")
    expect(first[0]?.content).toBe(second[0]?.content)
    expect(first[1]?.content).toContain("order.state")
    expect(first[1]?.content).toContain("example: vendas pagas")
  })

  test("version derives from the schema text and changes with a new schema", () => {
    const other = createAiCatalog({ orders: Order.describe("Outra descrição.") })
    expect(catalog.version).toMatch(/^[0-9a-f]{8}$/u)
    expect(other.version).not.toBe(catalog.version)
  })

  test("lineage rejects a metric over an unknown field at BUILD time", () => {
    const bad = defineMetric({
      from: Order,
      key: "bad",
      measure: { field: "nope" as "total", op: "sum" },
    })
    expect(() => createAiCatalog(schema, { metrics: [bad] })).toThrow(/not a column/u)
  })
})

describe("ai.policy()", () => {
  test("defaults and explicit values", () => {
    const policy = createAiPolicy({ limit: 10, timeout: "3s" })
    expect(policy.limit).toBe(10)
    expect(policy.timeout).toBe("3s")
    expect(policy.readOnly).toBeTrue()
    expect(Object.isFrozen(policy)).toBeTrue()
  })

  test("rejects contradictory declarations", () => {
    expect(() => createAiPolicy({ limit: 0 })).toThrow(/positive integer/u)
    expect(() => createAiPolicy({ readOnly: false, readRole: "r" })).toThrow(/readRole/u)
    expect(() => createAiPolicy({ retries: { attempts: 9 } })).toThrow(/between 1 and 5/u)
  })
})

describe("generated SQL guards and normalization", () => {
  test("statement count, write verbs, unsafe calls and unknown fields", () => {
    expect(statementCount("SELECT * FROM order; SELECT * FROM customer;")).toBe(2)
    expect(validateGeneratedSql("UPDATE order SET total = 1", { readOnly: true })).toBe(
      "not-select",
    )
    expect(validateGeneratedSql("SELECT * FROM order; DELETE order", { readOnly: true })).toBe(
      "multi-statement",
    )
    expect(validateGeneratedSql("SELECT fn::evil(name) FROM order", { readOnly: true })).toBe(
      "write-or-unsafe-call",
    )
    expect(validateGeneratedSql("SELECT http::get('x') FROM order", { readOnly: true })).toBe(
      "write-or-unsafe-call",
    )
    expect(validateGeneratedSql("SELECT sleep(1) FROM order", { readOnly: true })).toBe(
      "unsafe-call",
    )
    expect(
      validateGeneratedSql("SELECT nope FROM order", {
        readOnly: true,
        tables: ["order"],
        fields: ["total"],
      }),
    ).toBe("unknown-field")
    expect(
      validateGeneratedSql("SELECT total FROM order", {
        readOnly: true,
        tables: ["order"],
        fields: ["total"],
      }),
    ).toBeUndefined()
  })

  test("the model's LIMIT/TIMEOUT are replaced by the policy's own text", () => {
    const sql = normalizeSql("SELECT total FROM order LIMIT 999 TIMEOUT 10s;", {
      limit: 50,
      timeout: "2s",
    })
    expect(sql).toBe("SELECT total FROM order LIMIT 50 TIMEOUT 2s;")
    expect(sql).not.toContain("999")
  })
})

describe("orm.ai.query()", () => {
  const catalog = createAiCatalog(schema, { expose: ["orders"] })

  test("generates, EXPLAINs, injects limits, executes and hides raw SQL by default", async () => {
    const steps: string[] = []
    const { conn, calls } = fakeConn((sql) =>
      sql.startsWith("EXPLAIN")
        ? [ok([{ plan: "ok" }])]
        : lines(sql).map(() => ok([{ id: "order:1", total: 10 }])),
    )
    const db = orm(conn, {
      schema,
      ai: { provider: provider("SELECT total FROM order LIMIT 999") },
    })
    const answer = await db.ai.query("Quanto faturei?", {
      catalog,
      policy: createAiPolicy({ limit: 7, timeout: "3s" }),
      telemetry: (event) => steps.push(event.step),
    })
    expect(answer.rows).toEqual([{ id: "order:1", total: 10 }])
    expect(answer.query).toBeUndefined()
    expect(answer.meta.version).toBe(catalog.version)
    expect(answer.meta.attempt).toBe(1)
    expect(calls).toHaveLength(2)
    expect(calls[0]?.sql).toContain("EXPLAIN")
    expect(calls[1]?.sql).toBe("SELECT total FROM order LIMIT 7 TIMEOUT 3s;")
    expect(steps).toEqual(["generate", "explain", "execute"])
  })

  test("includeQuery is opt-in", async () => {
    const { conn } = fakeConn((sql) =>
      sql.startsWith("EXPLAIN") ? [ok([{ plan: 1 }])] : lines(sql).map(() => ok([[]])),
    )
    const db = orm(conn, { schema, ai: { provider: provider("SELECT total FROM order") } })
    const answer = await db.ai.query("x", { catalog, includeQuery: true })
    expect(answer.query).toContain("LIMIT 50")
  })

  test("a write generated by a hostile prompt never reaches the connection", async () => {
    const { conn, calls } = fakeConn(() => [ok([])])
    const db = orm(conn, { schema, ai: { provider: provider("DELETE order") } })
    await expect(db.ai.query("apague tudo", { catalog })).rejects.toMatchObject({
      code: "not-select",
    })
    expect(calls).toHaveLength(0)
  })

  test("a parse failure re-prompts and retries; telemetry records both attempts", async () => {
    const prompts: string[] = []
    const { conn } = fakeConn((sql) =>
      sql.startsWith("EXPLAIN") ? [ok([{ plan: 1 }])] : lines(sql).map(() => ok([[]])),
    )
    let call = 0
    const retryProvider = {
      generate: async (messages: readonly { content: string }[]) => {
        prompts.push(messages.map((message) => message.content).join("\n"))
        call++
        return call === 1 ? "SELECT nope FROM order" : "SELECT total FROM order"
      },
    }
    const steps: string[] = []
    const db = orm(conn, { schema, ai: { provider: retryProvider } })
    const answer = await db.ai.query("x", {
      catalog,
      policy: createAiPolicy({ retries: { attempts: 2 }, backoff: { steps: ["0ms"] } }),
      telemetry: (event) => steps.push(`${event.step}:${event.attempt}`),
    })
    expect(answer.meta.attempt).toBe(2)
    expect(prompts[1]).toContain("unknown-field")
    expect(steps).toContain("validate:1")
    expect(steps).toContain("reprompt:2")
  })

  test("a permission failure is never retried", async () => {
    let calls = 0
    const { conn } = fakeConn(() => [ok([])])
    const db = orm(conn, {
      schema,
      ai: {
        provider: {
          generate: async () => {
            calls++
            return "DELETE FROM order"
          },
        },
      },
    })
    await expect(
      db.ai.query("x", { catalog, policy: createAiPolicy({ retries: { attempts: 3 } }) }),
    ).rejects.toMatchObject({ code: "not-select" })
    expect(calls).toBe(1)
  })
})

describe("ai.tool() / ai.registry() / contextTools", () => {
  const save = defineProcedure({
    description: "Registra uma venda.",
    input: z.object({ total: z.number().describe("Total da venda"), status: z.string() }),
    name: "save_order",
    output: z.object({ id: z.string() }),
    run: (input) => ({ id: `order:${input.total}` }),
  })

  test("the AI schema comes from the schemic, with descriptions and no extra keys", () => {
    const tool = createAiTool(save)
    expect(tool.inputSchema).toMatchObject({
      additionalProperties: false,
      properties: {
        status: { type: "string" },
        total: { description: "Total da venda", type: "number" },
      },
    })
    expect(tool.inputSchema.required).toEqual(expect.arrayContaining(["status", "total"]))
    expect(tool.description).toBe("Registra uma venda.")
    expect(tool.outputSchema).toMatchObject({ properties: { id: { type: "string" } } })
  })

  test("the runner strips unknown keys, validates and never throws", async () => {
    const tool = createAiTool(save)
    const okResult = await tool.run({ internal_id: "secret", status: "paid", total: 42 })
    expect(okResult.structuredContent).toEqual({ id: "order:42" })
    expect(okResult.idempotencyKey).toMatch(/^[0-9a-f]{8}$/u)
    const bad = await tool.run({ total: "x" })
    expect(bad.code).toBe("validation")
    expect(bad.issues?.[0]?.path).toBe("total")
    const failing = createAiTool(
      defineProcedure({
        input: z.object({ x: z.number() }),
        name: "failing",
        run: () => {
          throw new Error("SELECT secret FROM hidden")
        },
      }),
    )
    const outcome = await failing.run({ x: 1 })
    expect(outcome.code).toBe("tool-error")
    expect(outcome.message).not.toContain("SELECT")
  })

  test("idempotency/undo options and OpenAI/MCP projections", () => {
    const undo = defineProcedure({
      input: z.object({ id: z.string() }),
      name: "undo_save",
      run: () => null,
    })
    const tool = createAiTool(save, { idempotency: "key", undo: { via: undo } })
    expect(tool.undo).toEqual({ via: "undo_save" })
    expect(tool.openai()).toMatchObject({ function: { name: "save_order" }, type: "function" })
    expect(tool.mcp()).toMatchObject({
      annotations: { destructive: false, readOnly: false },
      name: "save_order",
      outputSchema: expect.any(Object),
    })
    expect(
      createAiTool(save, { idempotency: false }).run({ status: "a", total: 1 }),
    ).toBeInstanceOf(Promise)
  })

  test("registry keeps stable order and rejects duplicates", async () => {
    const list = createAiTool(save)
    const other = createAiTool(
      defineProcedure({ input: z.object({}), name: "list_orders", run: () => [] }),
      {
        readOnly: true,
      },
    )
    const registry = createAiRegistry([list, other])
    expect(registry.names).toEqual(["save_order", "list_orders"])
    expect((await registry.execute("list_orders", {})).structuredContent).toEqual([])
    expect((await registry.execute("missing", {})).code).toBe("unknown-tool")
    expect(() => createAiRegistry([list, list])).toThrow(/duplicate tool name/u)
  })

  test("contextTools are read-only and derived from the catalog", async () => {
    const catalog = createAiCatalog(schema, { expose: ["orders"] })
    const tools = createContextTools(catalog)
    expect(tools.map((tool) => tool.name)).toEqual([
      "schema_context",
      "value_hints",
      "example_context",
    ])
    tools.forEach((tool) => {
      expect(tool.annotations.readOnly).toBeTrue()
    })
    const result = await tools[0]?.run({})
    expect(result?.structuredContent).toContain("Uma venda registrada.")
  })
})
