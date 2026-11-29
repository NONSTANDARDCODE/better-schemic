/* eslint-disable @typescript-eslint/explicit-function-return-type, @typescript-eslint/no-floating-promises, @typescript-eslint/no-magic-numbers, perfectionist/sort-objects, unicorn/no-useless-undefined -- The assertion checks that an invalid call throws synchronously. */
/** One focused test per API change from the M21/AI work — failures name the exact feature. */
import { describe, expect, test } from "bun:test"
import { RecordId } from "surrealdb"
import { z } from "zod"

import { renderOrmSurface } from "../../../src/cli/generate-orm"
import {
  createAiCatalog,
  createAiPolicy,
  createAiTool,
  defineProcedure,
} from "../../../src/surreal/orm/ai"
import { orm } from "../../../src/surreal/orm/client"
import { defineSearch } from "../../../src/surreal/orm/search"
import { zod } from "../../../src/surreal/plugins/zod"
import { s, table } from "../../../src/surreal/pure"
import { fakeConn, lines, ok } from "../orm-fixtures"

const User = table("user", {
  name: s.string(),
  age: s.int(),
  active: s.boolean(),
  embedding: s.array(s.number()).$hnsw({ dimension: 3 }),
})

describe("client.withSignal() scope", () => {
  test("every operation on the clone inherits the signal", async () => {
    const seen: number[] = []
    const query = {
      requestTimeout: (): unknown => query,
      responses: () => Promise.resolve([ok([])]),
      signal: () => {
        seen.push(1)
        return query
      },
    }
    const db = orm({ query: () => query } as never, { schema: { users: User } })
    const scoped = db.withSignal(new AbortController().signal)
    await scoped.users.findMany()
    await scoped.users.count()
    expect(seen).toHaveLength(2)
  })
})

describe("defineSearch() reusable descriptor", () => {
  test("carries config, resolves by table name and replays with new values", async () => {
    const { conn, calls } = fakeConn((sql) =>
      lines(sql).map((_, index) =>
        index === 1
          ? ok([{ id: new RecordId("user", "u1"), name: "A", rrf_score: 0.1 }])
          : ok(null),
      ),
    )
    const db = orm(conn, { schema: { users: User } })
    const search = defineSearch(User, {
      select: { id: true, name: true },
      sources: { bm25: { kind: "bm25", field: "name" } },
      fuse: { method: "rrf" },
    })
    expect(search.table).toBe("user")
    expect(search.config.sources.bm25.kind).toBe("bm25")
    const rows = await search(db, { query: "Ada" })
    expect(rows[0]?.rrf_score).toBe(0.1)
    expect(calls[0]?.vars).toContainValue("Ada")
  })
})

describe("batch modifiers and guard", () => {
  test(".retry() on a batch reaches the executor and replay is atomic", async () => {
    const { conn, calls } = fakeConn((sql) =>
      lines(sql).map((_, index) => ok(index === 1 ? [{ count: 1 }] : null)),
    )
    const db = orm(conn, { schema: { users: User } })
    const batch = db.batch(db.users.count({ where: { active: true } })).retry({ attempts: 1 })
    const [count] = await batch
    expect(count).toBe(1)
    expect(calls).toHaveLength(1)
  })

  test("batch rejects arguments that were not compiled by a delegate", () => {
    const { conn } = fakeConn(() => [ok(null)])
    const db = orm(conn, { schema: { users: User } })
    expect(() => (db.batch as (...args: unknown[]) => unknown)(Promise.resolve(1))).toThrow(
      /no batch plan/u,
    )
  })
})

describe("zod plugin issues", () => {
  test("reports every failing field in one OrmError", () => {
    const db = orm(fakeConn(() => [ok([])]).conn, {
      schema: { users: User },
      plugins: [
        zod({
          schemas: {
            user: z.object({ name: z.string(), age: z.number() }),
          },
        }),
      ],
    })
    try {
      db.users.create({
        data: { name: 1 as never, age: "x" as never, active: true, embedding: [] },
      })
      expect.unreachable("validation must throw")
    } catch (error) {
      expect((error as { issues?: readonly unknown[] }).issues?.length).toBe(2)
    }
  })
})

describe("upsert patch guards", () => {
  test("patches are required and non-strict targets are rejected", () => {
    const db = orm(fakeConn(() => [ok([])]).conn, { schema: { users: User } })
    expect(() => db.users.upsert({ where: { id: "user:a" }, mode: "patch" } as never)).toThrow(
      /data.*create.*update.*patches/u,
    )
    expect(() =>
      db.users.upsert({
        where: { id: "user:a" },
        mode: "patch",
        onMissing: "create",
        patches: [{ op: "replace", path: "/age", value: 1 }],
      }),
    ).toThrow(/existing, uniquely targeted/u)
  })
})

describe("search guards", () => {
  test("ANN needs a non-empty embedding; fusion rejects unknown methods", () => {
    const db = orm(fakeConn(() => [ok([])]).conn, { schema: { users: User } })
    expect(() =>
      db.users.search({
        query: "x",
        sources: { ann: { kind: "ann", field: "embedding" } },
        fuse: { method: "rrf" },
      }),
    ).toThrow(/non-empty "embedding"/u)
    expect(() =>
      db.users.search({
        query: "x",
        sources: { bm25: { kind: "bm25", field: "name" } },
        fuse: { method: "unknown" as "rrf" },
      }),
    ).toThrow(/fuse.method/u)
  })
})

describe("validate modes", () => {
  test("row mode accepts id and computed fields, update mode stays partial", () => {
    const db = orm(fakeConn(() => [ok([])]).conn, { schema: { users: User } })
    expect(
      db.users.validate.safeParse(
        { id: new RecordId("user", "a"), name: "A", age: 1, active: true, embedding: [] },
        { mode: "row" },
      ).success,
    ).toBeTrue()
    expect(db.users.validate.safeParse({ active: true }, { mode: "update" }).success).toBeTrue()
    expect(db.users.validate.safeParse({ name: "A" }).success).toBeFalse()
  })
})

describe("AOT surface", () => {
  test("the generated facade exposes ai, batch and withSignal as static getters", () => {
    const source = renderOrmSurface({
      clientExpr: "getOrmClient",
      models: ["users"],
      providerImport: "./db/orm-provider",
      schemaExport: "schema",
      schemaImport: "./db/schema",
    })
    expect(source).toContain("get ai()")
    expect(source).toContain("get batch()")
    expect(source).toContain("get withSignal()")
  })
})

describe("AI declarations", () => {
  test("catalog and policy reject contradictory declarations", () => {
    const catalog = createAiCatalog({ users: User }, { expose: ["users"] })
    expect(catalog.tables).toEqual(["user"])
    expect(() => createAiPolicy({ timeout: "0", limit: -1 })).toThrow(/positive integer/u)
    expect(() =>
      defineProcedure({ name: "bad name", input: z.object({}), run: () => null }),
    ).toThrow(/invalid procedure name/u)
    const tool = createAiTool(
      defineProcedure({ input: z.object({ x: z.number() }), name: "t", run: () => null }),
    )
    expect(tool.annotations).toEqual({ destructive: false, readOnly: false })
  })
})
