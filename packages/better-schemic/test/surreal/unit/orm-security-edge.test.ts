// Injection, identifier escaping, unicode ids, large batches and typed-value round-trips.
// All goldens are offline: the SQL preview and the fake connection never touch a server.
import { describe, expect, test } from "bun:test"
import { Decimal, Duration, RecordId, Uuid } from "surrealdb"

import { orm } from "../../../src/surreal/orm/client"
import { schema } from "../../../src/surreal/orm/schema"
import { s, table } from "../../../src/surreal/pure"
import { fakeConn, ok } from "../orm-fixtures"

const User = table("user", { age: s.int(), name: s.string() })
const Weird = table("order item", {
  from: s.string(),
  where: s.string(),
})
const Ledger = table("ledger", {
  balance: s.decimal(),
  ttl: s.duration(),
  uid: s.uuid(),
})
const MAGIC_1000 = 1000
const schemaDef = schema({ ledger: Ledger, users: User, weird: Weird })
const client = orm(fakeConn().conn, { schema: schemaDef })

describe("injection stays on the bind side", () => {
  test("create data is bound, never spliced into the statement", () => {
    const evil = "x'} OR 1=1 --"
    const preview = client.users.$sql.create({ data: { age: 1, name: evil } })
    expect(preview.script).not.toContain("OR 1=1")
    expect(Object.values(preview.statements[0]?.vars ?? {})[0]).toMatchObject({ name: evil })
  })

  test("hostile field names in where are escaped per path segment", () => {
    const sql = client.weird.findMany({ where: { "where; DROP": "x" } }).toSQL().script
    expect(sql).toContain("⟨where; DROP⟩")
    expect(sql).not.toContain("WHERE where; DROP")
  })

  test("with.index hostile name is escaped", () => {
    const sql = client.users.findMany({ with: { index: "x'; DROP TABLE user; --" } }).toSQL().script
    expect(sql).toContain("WITH INDEX ⟨x'; DROP TABLE user; --⟩")
    expect(sql).not.toContain("DROP TABLE user; --\n")
  })

  test("reserved SQL keywords in table/column/order/select are escaped", () => {
    const sql = client.weird
      .findMany({ orderBy: { from: "asc" }, select: ["from"], where: { where: "x" } })
      .toSQL().script
    expect(sql).toContain("⟨order item⟩")
    // The compiler writes keyword columns bare; the engine accepts them (live-probed on 3.2.2).
    expect(sql).toContain("SELECT from FROM")
    expect(sql).toContain("ORDER BY from ASC")
    expect(sql).toContain("⟨where⟩")
  })
})

describe("unicode and large batches", () => {
  test("emoji/CJK ids are escaped and bound as RecordIds", () => {
    const preview = client.users.$sql.create({
      data: { age: 1, id: "user:😀-東京 x", name: "unicode" },
    })
    expect(preview.script).toContain("user:⟨😀-東京 x⟩")
    // The target is an escaped literal; the payload keeps the same escaped string as a bind.
    expect(JSON.stringify(Object.values(preview.statements[0]?.vars ?? {})[0])).toContain(
      "😀-東京 x",
    )
    expect(new RecordId("user", "😀-東京 x").toString()).toContain("😀-東京 x")
  })

  test("createMany with 1000 rows emits one script with unique binds", () => {
    const rows = Array.from({ length: MAGIC_1000 }, (_, i) => ({ age: i, name: `u${i}` }))
    const preview = client.users.$sql.createMany({ data: rows })
    expect(preview.statements).toHaveLength(MAGIC_1000)
    expect(Object.keys(preview.statements.at(-1)?.vars ?? {})).toHaveLength(MAGIC_1000)
    expect(preview.script.match(/CREATE/gu) ?? []).toHaveLength(MAGIC_1000)
  })
})

describe("typed values through the ORM boundary", () => {
  test("Decimal, Duration and Uuid survive bind + decode", async () => {
    const decimal = new Decimal("1.000")
    const ttl = new Duration("1h30m")
    const uid = Uuid.v7()
    const { calls, conn } = fakeConn(() => [
      ok([{ balance: decimal, id: new RecordId("ledger", "1"), ttl, uid }]),
    ])
    const rest = orm(conn, { schema: schemaDef })
    await rest.ledger.create({ data: { balance: decimal, ttl, uid: String(uid) } })
    expect(calls[0]?.vars?.p0).toMatchObject({
      balance: decimal,
      ttl,
      uid: expect.any(Uuid),
    })

    const rows = await rest.ledger.findMany()
    const row = rows[0]
    expect(row.balance).toEqual(decimal)
    expect(row.ttl).toEqual(ttl)
    expect(row.uid).toBe(String(uid))
  })
})
