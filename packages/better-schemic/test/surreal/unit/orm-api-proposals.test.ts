/* eslint-disable @typescript-eslint/explicit-function-return-type, @typescript-eslint/no-deprecated, @typescript-eslint/no-magic-numbers, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, prettier/prettier, unicorn/consistent-function-scoping, unicorn/no-thenable -- Comments and untyped fixtures record runtime contracts where a rewrite would lose meaning. */
/** API proposals from docs/ORM-API-SUGGESTIONS.md — behavioral tests for the new surface. */
import { describe, expect, test } from "bun:test"
import { RecordId } from "surrealdb"
import { z } from "zod"

import { param, surql } from "../../../src/surreal"
import { defineApi } from "../../../src/surreal/orm/api"
import { orm } from "../../../src/surreal/orm/client"
import { OrmError } from "../../../src/surreal/orm/errors"
import { zod } from "../../../src/surreal/plugins/zod"
import { defineFn, relation, s, table } from "../../../src/surreal/pure"
import { fakeConn, lines, ok } from "../orm-fixtures"

const User = table("user", {
  active: s.boolean(),
  age: s.int(),
  name: s.string(),
})

const raw = (id: string, name: string): Record<string, unknown> => ({
  active: true,
  age: 30,
  id: new RecordId("user", id),
  name,
})

describe("row helpers — .val()/.at()", () => {
  test("picks rows client-side without changing the SQL", async () => {
    const { calls, conn } = fakeConn(() => [ok([raw("a", "A"), raw("b", "B")])])
    const db = orm(conn, { schema: { users: User } })
    const pending = db.users.findMany({ select: { id: true, name: true } })

    expect(await pending.val()).toEqual({ id: new RecordId("user", "a"), name: "A" })
    expect(await pending.at(-1)).toEqual({ id: new RecordId("user", "b"), name: "B" })
    expect(await pending.at(9)).toBeUndefined()
    expect(await pending).toHaveLength(2)
    expect(calls).toHaveLength(1) // one lazy query, shared by all helpers
    expect(calls[0]?.sql).toBe("SELECT id, name FROM user;")
  })

  test("empty result yields undefined", async () => {
    const { conn } = fakeConn(() => [ok([])])
    const db = orm(conn, { schema: { users: User } })
    expect(await db.users.findMany().val()).toBeUndefined()
  })
})

describe("orderBy — map and nested paths", () => {
  test("a flat map compiles to the same ORDER BY as an array", async () => {
    const { calls, conn } = fakeConn(() => [ok([])])
    const db = orm(conn, { schema: { users: User } })
    await db.users.findMany({ orderBy: { age: "desc", name: "asc" } })
    expect(calls[0]?.sql).toBe("SELECT * FROM user ORDER BY age DESC, name ASC;")
  })

  test("a nested map flattens into a dotted path", async () => {
    const Nested = table("person", { name: s.object({ first: s.string(), last: s.string() }) })
    const { calls, conn } = fakeConn(() => [ok([])])
    const db = orm(conn, { schema: { people: Nested } })
    await db.people.findMany({ orderBy: { name: { last: "asc" } } })
    expect(calls[0]?.sql).toBe("SELECT * FROM person ORDER BY name.last ASC;")
  })
})

describe("hybrid search — BM25 / ANN / fuzzy fused with RRF", () => {
  const Doc = table("doc", {
    embedding: s.array(s.number()).$hnsw({ dimension: 3 }),
    name: s.string().$fulltext(),
  })
  const fused = [
    {
      ann_score: 0.8,
      bm25_score: 0.9,
      distance: 0.2,
      embedding: [0.1, 0.2, 0.3],
      ft_score: 0.9,
      fuzzy_score: 0.7,
      id: new RecordId("doc", "a"),
      name: "Ada",
      rrf_score: 0.03,
      score: 0.7,
    },
  ]

  test("fuses three rank lists in one round-trip, binding every value", async () => {
    const { calls, conn } = fakeConn((_sql) => [ok(null), ok(null), ok(null), ok(fused)])
    const db = orm(conn, { schema: { docs: Doc } })
    const rows = await db.docs.search({
      embedding: [0.1, 0.2, 0.3],
      fuse: { k: 60, method: "rrf" },
      limit: 20,
      query: "Ada",
      select: { id: true, name: true },
      sources: {
        ann: { field: "embedding", k: 5, kind: "ann" },
        bm25: { field: "name", kind: "bm25" },
        fuzzy: { field: "name", fn: "jw", kind: "fuzzy" },
      },
    })
    const sql = calls[0]?.sql ?? ""
    expect(calls).toHaveLength(1)
    expect(sql).toContain("name @1@ $p0")
    expect(sql).toContain("search::score(1) AS bm25_score")
    expect(sql).toContain("embedding <|5,40|> $p")
    expect(sql).toContain("vector::distance::knn() AS ann_score")
    expect(sql).toContain("fn::jw(name, $p0)")
    expect(sql).toContain("search::rrf([$__search_0, $__search_1, $__search_2], $p")
    expect(calls[0]?.vars).toContainValue("Ada")
    expect(calls[0]?.vars).toContainValue([0.1, 0.2, 0.3])
    expect(rows[0]).toMatchObject({
      ann_score: 0.8,
      bm25_score: 0.9,
      fuzzy_score: 0.7,
      id: new RecordId("doc", "a"),
      name: "Ada",
      rrf_score: 0.03,
    })
  })

  test("linear fusion validates one weight per source and emits search::linear", async () => {
    const { calls, conn } = fakeConn(() => [ok(null), ok(null), ok(fused)])
    const db = orm(conn, { schema: { docs: Doc } })
    const rows = await db.docs.search({
      fuse: { method: "linear", norm: "minmax", weights: [2, 1] },
      query: "Ada",
      sources: {
        bm25: { field: "name", kind: "bm25" },
        fuzzy: { field: "name", fn: "jw", kind: "fuzzy" },
      },
    })
    expect(calls[0]?.sql).toContain("search::linear([$__search_0, $__search_1], $p")
    expect(rows[0]?.linear_score).toBeUndefined() // fixture has no linear_score key
    expect(() =>
      db.docs.search({
        fuse: { method: "linear", norm: "minmax", weights: [1] },
        query: "Ada",
        sources: {
          bm25: { field: "name", kind: "bm25" },
          fuzzy: { field: "name", fn: "jw", kind: "fuzzy" },
        },
      }),
    ).toThrow(/one weight per source/u)
  })

  test("rejects unknown fields and function names before any round-trip", () => {
    const { calls, conn } = fakeConn(() => [ok([])])
    const db = orm(conn, { schema: { docs: Doc } })
    expect(() =>
      db.docs.search({
        fuse: { method: "rrf" },
        query: "Ada",
        sources: { bad: { field: "nope" as "name", kind: "bm25" } },
      }),
    ).toThrow(/is not a column/u)
    expect(() =>
      db.docs.search({
        fuse: { method: "rrf" },
        query: "Ada",
        sources: { bad: { field: "name", fn: "x; DROP", kind: "fuzzy" } },
      }),
    ).toThrow(/plain function name/u)
    expect(calls).toHaveLength(0)
  })

  test("client.batch() runs several ops in ONE atomic round-trip with a typed tuple", async () => {
    const { calls, conn } = fakeConn((sql) =>
      lines(sql).map((_, index) =>
        ok(index === 1 ? [raw("a", "A")] : (index === 2 ? [{ count: 2 }] : null)),
      ),
    )
    const db = orm(conn, { schema: { users: User } })
    const [rows, total] = await db.batch(
      db.users.findMany({ select: { id: true, name: true } }),
      db.users.count({ where: { active: true } }),
    )
    expect(rows).toEqual([{ id: new RecordId("user", "a"), name: "A" }])
    expect(total).toBe(2)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.sql).toContain("BEGIN TRANSACTION;")
    expect(calls[0]?.sql).toContain("COMMIT TRANSACTION;")
  })

  test(".signal()/.requestTimeout() reach the SDK query; retry replays a conflict", async () => {
    const seen = { signal: 0, timeout: 0 }
    const query = {
      requestTimeout: () => {
        seen.timeout++
        return query
      },
      responses: () => Promise.resolve([ok([raw("a", "A")])]),
      signal: () => {
        seen.signal++
        return query
      },
    }
    const conn = { query: () => query }
    const db = orm(conn as never, { schema: { users: User } })
    await db.users.findMany().signal(AbortSignal.timeout(10_000)).requestTimeout(5000)
    expect(seen.signal).toBe(1)
    expect(seen.timeout).toBe(1)

    const replay = { attempts: 0 }
    const replaying = {
      query: () => ({
        responses: () => {
          replay.attempts++
          if (replay.attempts === 1)
            return Promise.reject(new OrmError("WriteConflict", "conflict"))

          return Promise.resolve([ok([raw("b", "B")])])
        },
      }),
    }
    const db2 = orm(replaying as never, { schema: { users: User } })
    const rows = await db2.users.findMany({ retry: { attempts: 3, delayMs: 0 } })
    expect(replay.attempts).toBe(2)
    expect(rows).toEqual([{ active: true, age: 30, id: new RecordId("user", "b"), name: "B" }])
  })

  test("validate.safeParse/parse use the table's own schemas and report ALL issues", () => {
    const { conn } = fakeConn(() => [ok([])])
    const db = orm(conn, { schema: { users: User } })
    const bad = db.users.validate.safeParse({ age: "old", name: "A" })
    expect(bad.success).toBeFalse()
    if (!bad.success) {
      expect(bad.error.code).toBe("ValidationError")
      expect(bad.error.issues?.length).toBeGreaterThanOrEqual(1)
      expect(bad.error.issues?.some((issue) => issue.path === "age")).toBeTrue()
    }
    expect(db.users.validate.parse({ active: true, age: 1, name: "A" })).toEqual({
      active: true,
      age: 1,
      name: "A",
    })
    expect(db.users.validate.parse({ age: 1 }, { mode: "update" })).toEqual({ age: 1 })
    expect(() => db.users.validate.parse({ active: true, age: "x", name: 1 } as never)).toThrow(
      /2 validation errors/u,
    )
  })

  test("validated: false skips the zod plugin but not the codec", async () => {
    const { conn } = fakeConn(() => [ok([raw("a", "A")])])
    const db = orm(conn, {
      plugins: [zod({ schemas: { user: z.object({ name: z.string().min(3) }) } })],
      schema: { users: User },
    })
    expect(() => db.users.create({ data: { active: true, age: 1, name: "A" } })).toThrow(
      /validation error/u,
    )
    const result = await db.users.create({
      data: { active: true, age: 1, name: "A" },
      validated: false,
    })
    expect(result.name).toBe("A")
  })

  test("upsertDeltaMany returns one atomic delta envelope per row", async () => {
    const delta = (id: string, age: number) => [
      {
        after: { ...raw(id, "A"), age: age + 1 },
        before: { ...raw(id, "A"), age },
      },
    ]
    const { calls, conn } = fakeConn((sql) =>
      lines(sql).map((_, index) =>
        ok(index === 1 ? delta("a", 30) : (index === 2 ? delta("b", 40) : null)),
      ),
    )
    const db = orm(conn, { schema: { users: User } })
    const result = await db.users.upsertDeltaMany({
      data: [
        { data: { age: 31 }, where: { id: "user:a" } },
        { data: { age: 41 }, where: { id: "user:b" } },
      ] as never,
    })
    expect(result.data).toHaveLength(2)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.sql).toContain("BEGIN TRANSACTION;")
    expect(calls[0]?.sql).toContain("COMMIT TRANSACTION;")
  })

  test("upsert({ mode: 'patch' }) rewrites an existing target with JSON Patch", async () => {
    const { calls, conn } = fakeConn(() => [ok([raw("a", "A")])])
    const db = orm(conn, { schema: { users: User } })
    const result = await db.users.upsert({
      mode: "patch",
      patches: [{ op: "replace", path: "/age", value: 31 }],
      where: { id: "user:a" },
    })
    expect(result.name).toBe("A")
    expect(calls[0]?.sql).toContain("PATCH $p")
    expect(() =>
      db.users.upsert({
        mode: "patch",
        onMissing: "create",
        patches: [{ op: "replace", path: "/age", value: 31 }],
        where: { id: "user:a" },
      }),
    ).toThrow(/existing, uniquely targeted/u)
  })

  test("having and splitWhere lower to wrapper SELECTs", async () => {
    const Order = table("order", {
      amount: s.number(),
      customer: s.string(),
      products: s.array(s.object({ price: s.number(), quantity: s.int() })),
    })
    const { calls, conn } = fakeConn(() => [ok([{ customer: "A", total: 200 }])])
    const db = orm(conn, { schema: { orders: Order } })
    await db.orders.aggregate({
      groupBy: ["customer"],
      having: { total: { gt: 100 } },
      select: { customer: "customer", total: { sum: "amount" } },
    })
    expect(calls[0]?.sql).toContain("SELECT * FROM (SELECT")
    expect(calls[0]?.sql).toContain(") WHERE total > $p")

    const { calls: c2calls, conn: c2 } = fakeConn(() => [ok([])])
    const db2 = orm(c2, { schema: { orders: Order } })
    await db2.orders.aggregate({
      groupBy: ["customer"],
      select: { customer: "customer", total: { sum: "amount" } },
      split: "products",
      splitWhere: { quantity: { gt: 1 } },
    })
    expect(c2calls[0]?.sql).toContain("SELECT * FROM (SELECT")
    // The compiler rebases the element predicate onto the split idiom: the SPLIT subquery still
    // carries the array element under `products`, so bare `quantity` would not resolve (4.x).
    expect(c2calls[0]?.sql).toContain("WHERE products.quantity > $p")
  })

  test(".$regex() accepts a custom Zod message without changing the DDL", () => {
    const field = s.string().$regex("^[0-9]{11}$", { message: "CPF deve conter apenas números" })
    const result = field.safeParse("123")
    expect(result.success).toBeFalse()
    if (!result.success)
      expect(result.error.issues[0]?.message).toBe("CPF deve conter apenas números")
    const legacy = s.string().$regex("^[0-9]{11}$")
    expect(legacy.safeParse("123").success).toBeFalse()
  })

  test("aggregate accepts a surql expression operand (also through split)", async () => {
    const Order = table("order", {
      customer: s.string(),
      products: s.array(s.object({ price: s.number(), quantity: s.int() })),
    })
    const { calls, conn } = fakeConn(() => [ok([{ _count: 1, customer: "A", receita: 42 }])])
    const db = orm(conn, { schema: { orders: Order } })
    const rows = await db.orders.aggregate({
      groupBy: ["customer"],
      select: {
        customer: "customer",
        receita: { sum: surql`products.quantity * products.price`.as<number>() },
      },
      split: "products",
    })
    expect(rows[0]?.receita).toBe(42)
    const sql = calls[0]?.sql ?? ""
    // The compiler projects the fragment in the MIDDLE query, where `products` is already ONE
    // element, so the multiplication is scalar (4.x would otherwise multiply two arrays).
    expect(sql).toContain("(products.quantity * products.price) AS _split_expr_receita")
    expect(sql).toContain("math::sum(_split_expr_receita) AS receita")
    expect(sql).toContain(
      "FROM (SELECT products, customer AS _split_parent_customer FROM order SPLIT products)",
    )
  })

  test("graph traversal composes inside a select callback", async () => {
    const Person = table("person", { name: s.string() })
    const Product = table("product", { name: s.string() })
    const Bought = relation("bought", {}).from(Person).to(Product)
    const { calls, conn } = fakeConn(() => [ok([{ name: "Ada", products: [{ name: "P" }] }])])
    const db = orm(conn, { schema: { bought: Bought, persons: Person, products: Product } })
    const rows = await db.persons.findMany({
      select: (u) => ({
        name: u.name,
        products: u.graph((g) => g.out(Bought).select({ name: true })),
      }),
    })
    expect(rows[0]?.name).toBe("Ada")
    expect(calls[0]?.sql).toContain("(SELECT VALUE ->bought->product.{name} FROM ONLY $p")
  })

  test("typed callbacks lower to the same SQL as the object form (at compile time)", async () => {
    const { calls, conn } = fakeConn(() => [ok([raw("a", "A")])])
    const db = orm(conn, { schema: { users: User } })
    const rows = await db.users.findMany({
      orderBy: (u) => u.age.desc(),
      select: (u) => ({ id: u.id, name: u.name }),
      where: (u) => u.age.gte(18),
    })
    expect(rows[0]?.name).toBe("A")
    expect(calls).toHaveLength(1)
    expect(calls[0]?.sql).toBe("SELECT id, name FROM user WHERE age >= $p0 ORDER BY age DESC;")
    expect(calls[0]?.vars).toEqual({ p0: 18 })
  })

  test("nested includes compose select and include at depth > 1", async () => {
    const Publisher = table("publisher", { name: s.string() })
    const Author = table("author", {
      name: s.string(),
      publisher: s.recordId(() => Publisher),
    })
    const Book = table("book", {
      author: s.recordId(() => Author),
      title: s.string(),
    })
    const { calls, conn } = fakeConn(() => [
      ok([
        {
          author: {
            id: new RecordId("author", "a1"),
            name: "Ada",
            publisher: { id: new RecordId("publisher", "p1"), name: "P" },
          },
          id: new RecordId("book", "b1"),
          title: "T",
        },
      ]),
    ])
    const db = orm(conn, { schema: { authors: Author, books: Book, publishers: Publisher } })
    const rows = await db.books.findMany({
      include: {
        author: {
          include: { publisher: { select: { id: true, name: true } } },
          select: { id: true, name: true },
        },
      },
    })
    expect(calls[0]?.sql).toContain("FETCH author.publisher")
    expect(rows[0]?.author).toEqual({
      id: new RecordId("author", "a1"),
      name: "Ada",
      publisher: { id: new RecordId("publisher", "p1"), name: "P" },
    })
  })

  test("param() + .prepare() replay a compiled read with fresh named binds", async () => {
    const { calls, conn } = fakeConn(() => [ok([raw("a", "A")])])
    const db = orm(conn, { schema: { users: User } })
    const prepared = db.users
      .findMany({ select: { id: true, name: true }, where: { name: param<string>("name") } })
      .prepare("users.by-name")

    const first = await prepared.execute({ name: "Ada" })
    const second = await prepared.execute({ name: "Grace" })
    expect(first).toEqual(second)
    expect(prepared.name).toBe("users.by-name")
    expect(calls).toHaveLength(2)
    expect(calls[0]?.sql).toBe("SELECT id, name FROM user WHERE name = $name;")
    expect(calls[0]?.vars).toEqual({ name: "Ada" })
    expect(calls[1]?.vars).toEqual({ name: "Grace" })
    expect(prepared.toSQL().script).toContain("$name")
  })

  test("defineFn descriptors call with named, typed args", async () => {
    const { calls, conn } = fakeConn(() => [ok("hi Ada")])
    const db = orm(conn, { schema: { users: User } })
    const greet = defineFn("greet", { name: s.string() }, s.string())
    const result: string = await db.fn.call(greet, { name: "Ada" })
    expect(result).toBe("hi Ada")
    expect(calls[0]?.sql).toBe("RETURN fn::greet($p0);")
    expect(calls[0]?.vars).toEqual({ p0: "Ada" })
  })

  test("defineApi descriptors type request/response per verb", async () => {
    const invoked: { body?: unknown; path?: string } = {}
    const request = {
      header: () => request,
      query: () => request,
      then: (onfulfilled: (value: unknown) => unknown) =>
        Promise.resolve({ body: { text: "hi" }, status: 200 }).then(onfulfilled),
    }
    const conn = {
      api: () => ({
        post: (path: string, body: unknown) => {
          invoked.path = path
          invoked.body = body
          return request
        },
      }),
      query: () => ({ responses: () => Promise.resolve([ok([])]) }),
    }
    const db = orm(conn as never, { schema: { users: User } })
    const echo = defineApi("/echo", {
      post: { request: s.object({ text: s.string() }), response: s.object({ text: s.string() }) },
    })
    const response = await db.api(echo).post({ text: "hi" })
    expect(response.text).toBe("hi")
    expect(invoked).toEqual({ body: { text: "hi" }, path: "/echo" })
  })

  test(".toSQL() previews the statements without executing", () => {
    const { calls, conn } = fakeConn(() => [ok([])])
    const db = orm(conn, { schema: { docs: Doc } })
    const plan = db.docs
      .search({
        fuse: { method: "rrf" },
        query: "Ada",
        sources: { bm25: { field: "name", kind: "bm25" } },
      })
      .toSQL()
    expect(plan.statements).toHaveLength(2)
    expect(plan.script).toContain("search::rrf(")
    expect(calls).toHaveLength(0)
  })
})
