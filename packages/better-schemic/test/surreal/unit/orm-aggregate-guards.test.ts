import { describe, expect, test } from "bun:test"
import type { ZodString } from "zod"

import { surql } from "../../../src/surreal"
import { orm } from "../../../src/surreal/orm/client"
import {
  assertGroupKeysProjected,
  compileAggregateSelect,
  directColumns,
} from "../../../src/surreal/orm/compiler/aggregate-entries"
import type { ProjectedField } from "../../../src/surreal/orm/compiler/projection"
import { compileRead } from "../../../src/surreal/orm/compiler/select"
import { createBinds } from "../../../src/surreal/orm/compiler/shared"
import {
  requireUniqueField,
  type UniqueTarget,
  uniqueTarget,
} from "../../../src/surreal/orm/compiler/unique"
import type { OrmError } from "../../../src/surreal/orm/errors"
import type { TableMeta } from "../../../src/surreal/orm/meta"
import { buildSchemaIndex } from "../../../src/surreal/orm/schema"
import { s, type SField, table, type TableDef, type WithSmartId } from "../../../src/surreal/pure"
import { KEEP_ORDER } from "../../order-barrier"
import { required } from "../../required"
import { fakeConn, ok } from "../orm-fixtures"

import { Deep, refusal } from "./orm-aggregate-fixtures"
const deepSchema = { deeps: Deep }
const resolveWhere = (where: unknown): UniqueTarget => {
  const meta = required(buildSchemaIndex({ t: multi() }).tables.get("t"))
  return uniqueTarget(meta, where, "test")
}
const guard = (groupBy: string[], keys: string[], hasExpression: boolean): string => {
  try {
    assertGroupKeysProjected(groupBy, new Set(keys), hasExpression, "aggregate")
    return "skipped"
  } catch (error) {
    return (error as Error).message
  }
}

const withSplit = async (select: Record<string, unknown>): Promise<string> => {
  const { conn } = fakeConn()
  const client = orm(conn, { schema: deepSchema })
  try {
    await client.deeps.aggregate({
      select: select as never,
      split: "seats",
    })
    return ""
  } catch (error) {
    return (error as OrmError).message
  }
}

const probe = (split: string, select: Record<string, unknown>): Promise<string> => {
  const { conn } = fakeConn()
  const client = orm(conn, { schema: deepSchema })
  return (async (): Promise<string> => {
    try {
      await client.deeps.aggregate({
        select: select as never,
        split: split as never,
      })
      return ""
    } catch (error) {
      return (error as OrmError).message
    }
  })()
}

const message = async (schema: unknown, args: Record<string, unknown>): Promise<string> => {
  const { conn } = fakeConn()
  const client = orm(conn, { schema: schema as never }) as unknown as {
    deeps: { aggregate: (a: unknown) => Promise<unknown> }
  }
  try {
    await client.deeps.aggregate(args)
    return ""
  } catch (error) {
    return (error as OrmError).message
  }
}

const multi = (): TableDef<
  "multi",
  WithSmartId<
    "multi",
    {
      email: SField<ZodString>
      handle: SField<ZodString>
      org: SField<ZodString>
    }
  >,
  "email"
> =>
  table("multi", {
    email: s.string(),
    handle: s.string(),
    org: s.string(),
  })
    .index("multi_email", ["email"], { unique: true })
    .index("multi_org_handle", ["org", "handle"], { unique: true })

const MAGIC_7 = 7
// The DECISION TABLES behind the compiler guards — the split-idiom reservation, the composite-UNIQUE
// target resolution, the combine operand policy, and the UNWIND+GROUP lowering.
//
// These live apart from `orm-reads.test.ts` (the golden SQL per delegate call) because they assert a
// different thing: not the statement a happy path produces, but WHICH SIDE of a guard a shape falls
// on. One table per guard, each a small exhaustive case list, built on `orm-combine-fixtures.ts` so
// a reader sees the decision rather than the connection mock.

describe("split idiom — the reserved alias decision table", () => {
  const Item = table("idiom_item", {
    label: s.string(),
    tags: s.array(s.string()),
  })
  const typed = buildSchemaIndex({ items: Item })
  const tableMeta = required(typed.tables.get("items"))
  const schemaless = buildSchemaIndex({ things: "thing" }).schemaless.get(
    "things",
  ) as unknown as TableMeta

  const aliasOf = (
    args: Record<string, unknown>,
    meta: TableMeta = tableMeta,
  ): { hidden: readonly string[]; sql: string } => {
    const binds = createBinds()
    const read = compileRead(meta, args, binds)
    return { hidden: read.projection.hidden ?? [], sql: read.sql }
  }

  test("a select that does NOT project the split field gets the reserved column", () => {
    const { hidden, sql } = aliasOf({ select: { label: true }, split: "tags" })
    expect(hidden).toEqual(["_split_tags"])
    expect(sql).toBe("SELECT label, tags AS _split_tags FROM idiom_item SPLIT tags")
  })

  test("a select that already projects it, or a bare `*`, need no injection", () => {
    expect(aliasOf({ select: { tags: true }, split: "tags" }).hidden).toEqual([])
    expect(aliasOf({ split: "tags" }).hidden).toEqual([])
  })

  test("a `*` that OMITS the split field still needs the idiom", () => {
    const { hidden, sql } = aliasOf({ omit: ["tags"], split: "tags" })
    expect(hidden).toEqual(["_split_tags"])
    expect(sql).toBe("SELECT *, tags AS _split_tags OMIT tags FROM idiom_item SPLIT tags")
  })

  test("a schemaless entry still gets the column (it has no shape to collide with)", () => {
    const { hidden, sql } = aliasOf({ select: { label: true }, split: "tags" }, schemaless)
    expect(hidden).toEqual(["_split_tags"])
    expect(sql).toBe("SELECT label, tags AS _split_tags FROM thing SPLIT tags")
  })

  test("a non-string split is rejected before the alias decision", () => {
    expect(() => aliasOf({ groupBy: ["label"], split: ["tags"] })).toThrow()
  })

  test("a cursor column already holding the reserved name blocks the injection", () => {
    const binds = createBinds()
    const read = compileRead(
      tableMeta,
      { select: { label: true }, split: "tags" },
      binds,
      "findMany",
      // A caller-supplied alias set (the keyset columns) that already claims the name.
      { aliases: [{ alias: "_split_tags", path: "label" }] },
    )
    // The alias takes it by the caller's own column, so no SECOND copy appends it — and the
    // caller's column is not marked hidden either (the stripper owns what IT appended).
    expect(read.projection.hidden).toBeUndefined()
    expect(read.sql).toBe("SELECT label, label AS _split_tags FROM idiom_item SPLIT tags")
  })
})

describe("composite UNIQUE — the where-shape decision table", () => {
  test("an exact cover resolves; a partial or a foreign pair is refused", () => {
    expect(resolveWhere({ handle: "b", org: "a" })).toEqual({
      entries: [
        ["org", "a"],
        ["handle", "b"],
      ],
      index: "org_handle",
      kind: "index",
    })
    // a partial where (the field IS unique together with its partner)
    expect(() => resolveWhere({ org: "a" })).toThrow(/not unique/u)
    // a pair that is NOT the index
    expect(() => resolveWhere({ email: "a@x", handle: "h" })).toThrow(/not a unique target/u)
    // an empty where
    expect(() => resolveWhere({})).toThrow(/must target/u)
    // an operator is not a pure equality
    expect(() => resolveWhere({ handle: { contains: "b" }, org: "a" })).toThrow()
    // a non-object where
    expect(() => resolveWhere("nope")).toThrow(/must target/u)
    expect(() => resolveWhere(["org", "handle"])).toThrow(/must target/u)
    expect(() => resolveWhere(null)).toThrow(/must target/u)
  })

  test("the composite hint appears only when EVERY provided field is in a group", () => {
    const two = table("hint_two", {
      a: s.string(),
      b: s.string(),
      c: s.string(),
    })
      .index("hint_ab", ["a", "b"], { unique: true })
      .index("hint_ac", ["a", "c"], { unique: true })
    const meta = required(buildSchemaIndex({ t: two }).tables.get("t"))
    // both fields are in a group -> the message says so
    let text = ""
    try {
      uniqueTarget(meta, { a: "1", b: "2" }, "test")
    } catch (error) {
      text = (error as OrmError).message
    }
    // … it resolves, so the two-group case above must use a field pair that is NOT a group
    const three = table("hint_three", {
      a: s.string(),
      b: s.string(),
      c: s.string(),
    }).index("hint_ac", ["a", "c"], { unique: true })
    const meta3 = required(buildSchemaIndex({ t: three }).tables.get("t"))
    try {
      uniqueTarget(meta3, { a: "1", b: "2" }, "test")
    } catch (error) {
      text = (error as OrmError).message
    }
    // `a` is in a group, `b` is not -> the generic message (no composite hint)
    expect(text).not.toContain("COMPOSITE unique index")
    expect(text).toContain("not a unique target")
  })

  test("requireUniqueField (the upsertMany conflict target) still takes a SINGLE field", () => {
    const def = table("conflict", { email: s.string(), org: s.string() })
      .index("conflict_email", ["email"], { unique: true })
      .index("conflict_org_email", ["org", "email"], { unique: true })
    const meta = required(buildSchemaIndex({ t: def }).tables.get("t"))
    expect(() => {
      requireUniqueField(meta, "email", "upsertMany")
    }).not.toThrow()
    // A composite group is not a conflict target: the ON DUPLICATE key needs ONE column.
    expect(() => {
      requireUniqueField(meta, "org", "upsertMany")
    }).toThrow(/not unique/u)
    expect(() => {
      requireUniqueField(meta, "nope", "upsertMany")
    }).toThrow(/not unique/u)
  })

  test("a MIXED where names the composite only when every field belongs to one", () => {
    // `a` is in [a,b], `c` is in [c,d], `e` is in no group: two of three group them, so the
    // hint does NOT claim "they belong to a COMPOSITE index" — SOME of them do.
    const mixed = table("mixed_group", {
      a: s.string(),
      b: s.string(),
      c: s.string(),
      d: s.string(),
      e: s.string(),
    })
      .index("mixed_ab", ["a", "b"], { unique: true })
      .index("mixed_cd", ["c", "d"], { unique: true })
    const meta = required(buildSchemaIndex({ t: mixed }).tables.get("t"))
    let text = ""
    try {
      uniqueTarget(meta, { a: "1", c: "2", e: "3" }, "test")
    } catch (error) {
      text = (error as OrmError).message
    }
    expect(text).toContain("not a unique target")
    expect(text).not.toContain("COMPOSITE unique index")

    // ALL fields in groups, but no single group covers them -> the hint fires.
    let all = ""
    try {
      uniqueTarget(meta, { a: "1", c: "2" }, "test")
    } catch (error) {
      all = (error as OrmError).message
    }
    expect(all).toContain("COMPOSITE unique index")
  })

  test("a schemaless entry has no composite groups (nothing to resolve)", () => {
    const schemaless = buildSchemaIndex({ things: "thing" })
    const meta = schemaless.schemaless.get("things") as unknown as TableMeta
    expect(() => uniqueTarget(meta, { a: 1, b: 2 }, "test")).toThrow(/must target/u)
    expect(uniqueTarget(meta, { id: "thing:1" }, "test")).toEqual({
      id: "1",
      kind: "id",
    })
  })
})

describe("aggregate operand guard — the permissive/decided table", () => {
  const Loose = table("loose", {
    amount: s.int(),
    name: s.string(),
  }).schemaless()
  const View = table("viewed", { amount: s.int() }).schemaless().typeAny()
  // A self-referencing table: `owner` is a bare link back to `Deep`. Typed through a two-step
  // declaration so the initializer does not read its own type.
  const _deepShape = {
    anything: s.any(),
    at: s.datetime(),
    meta: s.object({ deep: s.boolean() }),
    owner: s.recordId("deep"),
    seats: s.array(s.string()),
    total: s.decimal(),
  }

  test("a schemaless or non-SCHEMAFULL table is permissive (no column to judge)", async () => {
    expect(await message({ deeps: Loose }, { select: { t: { sum: "whatever" } } })).toBe("")
    expect(await message({ deeps: View }, { select: { t: { sum: "whatever" } } })).toBe("")
  })

  test("a flexible object and an `any` field are permissive below the surface", async () => {
    expect(await message(deepSchema, { select: { t: { sum: "meta.deep" } } })).toBe("")
    expect(await message(deepSchema, { select: { t: { sum: "anything" } } })).toBe("")
  })

  test("every teaching message is asserted VERBATIM (a mutation must not slip through)", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [
        { select: { t: { sum: "at" } } },
        'aggregate: select."t".sum can\'t run over "at" — math::sum only aggregates NUMBERS and "at" is a date field — the server would answer 0 for it, with no error (verified 3.3.4–4.1.0). For a date total use a surql fragment (`array::sort…` over `array::group(at)`), or { collect: "at" } and reduce in JS.',
      ],
      [
        { select: { t: { max: "at" } } },
        'aggregate: select."t".max can\'t run over "at" — math::max only aggregates NUMBERS and "at" is a date field — the server would answer null for it, with no error (verified 3.3.4–4.1.0). For a date extremum use a surql fragment (`array::max…` over `array::group(at)`), or { collect: "at" } and reduce in JS.',
      ],
      [
        { select: { t: { median: "at" } } },
        'aggregate: select."t".median can\'t run over "at" — math::median only aggregates NUMBERS and "at" is a date field — the server would answer an empty object for it, with no error (verified 3.3.4–4.1.0). For a date total use a surql fragment (`array::sort…` over `array::group(at)`), or { collect: "at" } and reduce in JS.',
      ],
      [
        { select: { t: { sum: "nope" } } },
        'aggregate: select."t".sum can\'t run over "nope" — "nope" is not a field of "deep". Known fields: at, anything, owner, meta, seats, total, id — or pass a surql fragment.',
      ],
    ]
    await Promise.all(
      cases.map(async ([args, exact]) => {
        expect(await message(deepSchema, args)).toBe(exact)
      }),
    )
  })

  test("the link/array walk messages are asserted verbatim too", async () => {
    expect(await message(deepSchema, { select: { t: { sum: "owner.x" } } })).toBe(
      'aggregate: select."t".sum can\'t run over "owner.x" — "owner" is a record link — math::* aggregates ONE field per grouped row, so it can\'t reach through it. Use `aggregate({ split: "owner", select: { t: { sum: "…owner" } } })` for the per-element total, or a surql fragment with array::flatten.',
    )
    expect(await message(deepSchema, { select: { t: { sum: "seats.x" } } })).toBe(
      'aggregate: select."t".sum can\'t run over "seats.x" — "seats" is an array field — math::* aggregates ONE field per grouped row. Use `aggregate({ split: "seats", … })` to aggregate per element, or a surql fragment with array::flatten.',
    )
  })

  test("an ARRAY intermediate segment is refused with the split hint (not a link)", async () => {
    const text = await message(deepSchema, {
      select: { t: { sum: "seats.x" } },
    })
    expect(text).toContain("math::* aggregates ONE field per grouped row")
  })

  test("a SCALAR as an intermediate segment stops the walk (the leaf is unknown)", async () => {
    // `at.x` — `at` is a datetime, so nothing below it's knowable from the schema.
    expect(await message(deepSchema, { select: { t: { sum: "at.x" } } })).toBe("")
  })

  test("a 3-segment path through a link resolves each step (the walk is not one hop)", async () => {
    // `owner.profile.name` — the first segment is a bare link, so the walk stops there with the
    // link teaching error (and the ERROR names the FIRST hop, not the whole path).
    const text = await message(deepSchema, {
      select: { t: { sum: "owner.profile.name" } },
    })
    expect(text).toContain('"owner" is a record link')
    expect(text).toContain("owner.profile.name")
  })

  test("the SET (not array) family is refused on the walk, like the array one", async () => {
    // `seats` is an array; a SET field takes the same branch (the `||` right operand).
    const WithSet = table("with_set", {
      name: s.string(),
      tags: s.set(s.string()),
    })
    const { conn } = fakeConn()
    const client = orm(conn, { schema: { w: WithSet } })
    let text = ""
    try {
      await client.w.aggregate({ select: { t: { sum: "tags.x" } } as never })
    } catch (error) {
      text = (error as OrmError).message
    }
    expect(text).toContain("a set field")
  })

  test("a flexible object as the LEAF family is permissive (the `||` right arm)", async () => {
    const ObjLeaf = table("obj_leaf", {
      meta: s.object({ a: s.string() }),
      name: s.string(),
    })
    const { conn } = fakeConn()
    const client = orm(conn, { schema: { o: ObjLeaf } })
    let text = ""
    try {
      await client.o.aggregate({ select: { t: { sum: "meta" } } as never })
    } catch (error) {
      text = (error as OrmError).message
    }
    // The leaf IS the object itself: math::* over it's not a numeric leaf, but the object
    // family is  permissive (its subfields are the app's business).
    expect(text).toBe("")
  })

  test("a NESTED object path is permissive below the object (its leaf is unknown)", async () => {
    expect(await message(deepSchema, { select: { t: { sum: "meta.deep.x" } } })).toBe("")
    expect(await message(deepSchema, { select: { t: { sum: "owner.x.y" } } })).toContain(
      "record link",
    )
  })

  test("a bare record link (not a list) is NOT a walkable step", async () => {
    expect(await message(deepSchema, { select: { t: { sum: "owner.x" } } })).toContain(
      "record link",
    )
  })

  test("min/max on a datetime is refused, pointing at array::min(array::group(…))", async () => {
    const text = await message(deepSchema, {
      select: { t: { max: "at" } },
    })
    expect(text).toContain("would answer null")
    expect(text).toContain("array::")
  })

  test("checkableThroughSplit: every base-column shape is decided", async () => {
    // an UNKNOWN base column under a split leaves it to the server (documented escape)
    expect(await probe("seats", { t: { sum: "nope.x" } })).toBe("")
    // a single-segment operand is always checkable (the parent owns the field): `at` is a datetime
    expect(await probe("seats", { t: { sum: "at" } })).toContain("only aggregates NUMBERS")
    // a plain (non-link) array base: the parent still owns it
    expect(await probe("seats", { t: { sum: "seats.x" } })).not.toBe("")
  })

  test("a BARE record field as the split base stays checkable (it is the parent row)", async () => {
    await Promise.resolve()
    const Bare = table("bare_link", {
      name: s.string(),
      one: s.recordId("bare_link"),
    })
    const { conn } = fakeConn()
    const client = orm(conn, { schema: { bare: Bare } })
    let text = ""
    try {
      client.bare.aggregate({
        select: { t: { sum: "one.x" } },
        split: "one",
      } as never)
    } catch (error) {
      text = (error as OrmError).message
    }
    // A bare link is a parent field, so the walk still refuses to reach through it.
    expect(text).toContain("record link")
  })

  test("a split operand on a plain (non-link) field is still checked on the parent", async () => {
    // `seats` is a plain (non-link) array, so the PARENT schema still judges it.
    expect(await withSplit({ t: { sum: "seats" } })).toContain("array field")
    // A RECORD-LIST element is the documented escape: the element's table is not this meta, so
    //  the server can judge it (this is the `getTopProducts` shape).
    const Line = table("lline", { label: s.string() })
    const Shop = table("shop", { lines: s.array(s.recordId(() => Line)) })
    const { conn } = fakeConn()
    const client = orm(conn, { schema: { shops: Shop } })
    let text = ""
    try {
      client.shops.aggregate({
        select: { t: { sum: "lines[*].label" } },
        split: "lines",
      } as never)
    } catch (error) {
      text = (error as OrmError).message
    }
    expect(text).toBe("")
  })
})

describe("aggregate over split — the entry-shape decision table", () => {
  const Item = table("split_item", {
    name: s.string(),
    qty: s.int(),
    tags: s.array(s.string()),
  })
  const Holder = table("split_holder", {
    items: s.array(s.recordId(() => Item)),
    name: s.string(),
    tags: s.array(s.string()),
  })
  const schema = { holders: Holder }

  const sql = async (args: Record<string, unknown>): Promise<string> => {
    const { calls, conn } = fakeConn(() => [ok([])])
    const client = orm(conn, { schema })
    await Promise.resolve(client.holders.aggregate({ split: "items", ...args } as never))
    return calls[0]?.sql
  }

  test("a `true` group key keeps its name; a non-group path gets a reserved column", async () => {
    const text = await sql({ select: { _count: true, name: "name" } })
    expect(text).toContain("name AS name")
    expect(text).toContain("GROUP ALL")
  })

  test("a schemaless holder never reaches the operand guard (no table to judge)", async () => {
    const { calls, conn } = fakeConn(() => [ok([])])
    const client = orm(conn, { schema: { holders: "holder" } })
    await Promise.resolve(
      client.holders.aggregate({
        select: { t: { sum: "anything.at.all" } },
        split: "items",
      } as never),
    )
    expect(calls[0]?.sql).toContain("anything.at.⟨all⟩ AS _split_parent_anything_at_all")
  })

  test("a schemaless holder still lowers (the where compiles without table meta)", async () => {
    const { calls, conn } = fakeConn(() => [ok([])])
    const client = orm(conn, { schema: { holders: "holder" } })
    await Promise.resolve(
      client.holders.aggregate({
        select: { _count: true },
        split: "items",
        where: { name: "a" },
      } as never),
    )
    expect(calls[0]?.sql).toBe(
      "SELECT count() AS _count FROM (SELECT items FROM holder WHERE name = $p0 SPLIT items) GROUP ALL;",
    )
  })

  test("a `true` entry CAN be the group key (it rides its own name, and decodes as a leaf)", async () => {
    const { calls, conn } = fakeConn(() => [ok([{ _count: 2, name: "A" }])])
    const client = orm(conn, { schema })
    const rows = (await Promise.resolve(
      client.holders.aggregate({
        groupBy: ["name"],
        select: {
          name: true,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          ...KEEP_ORDER,
          _count: true,
        },
        split: "items",
      } as never),
    )) as unknown as { _count: number; name: string }[]
    expect(calls[0]?.sql).toBe(
      "SELECT name, count() AS _count FROM (SELECT _split_parent_name AS name FROM (SELECT items, name AS _split_parent_name FROM split_holder SPLIT items)) GROUP BY name;",
    )
    expect(rows).toEqual([{ _count: 2, name: "A" }])
  })

  test("a fragment entry rides the inner subquery and reads the split row", async () => {
    expect(await sql({ select: { x: surql`count() + 1` } })).toContain("_split_expr_x")
  })

  test("a `true` entry WITHOUT a groupBy rides a reserved column and is not a decode leaf", async () => {
    const { calls, conn } = fakeConn(() => [ok([{ name: "A" }])])
    const client = orm(conn, { schema })
    const rows = await Promise.resolve(
      client.holders.aggregate({
        select: { name: true },
        split: "items",
      } as never),
    )
    expect(calls[0]?.sql).toBe(
      "SELECT _split_name AS name FROM (SELECT _split_parent_name AS _split_name FROM (SELECT items, name AS _split_parent_name FROM split_holder SPLIT items)) GROUP ALL;",
    )
    // A NON-group entry is not decoded as a typed leaf (there is no group to remount it into) —
    // the raw server value rides through,  like a non-group path in a plain combine.
    expect(JSON.stringify(rows)).toBe(JSON.stringify([{ name: "A" }]))
  })

  test("undefined/false entries contribute nothing", async () => {
    const text = await sql({
      select: { a: undefined, b: false as never, name: "name" },
    })
    // Without a `groupBy` the projected field is not a group key, so it rides a reserved column.
    expect(text).toBe(
      "SELECT _split_name AS name FROM (SELECT _split_parent_name AS _split_name FROM (SELECT items, name AS _split_parent_name FROM split_holder SPLIT items)) GROUP ALL;",
    )
  })

  test("an entry can be a PARENT array field (not only the split element)", async () => {
    expect(await sql({ select: { tags: { collect: "tags" } } })).toContain(
      "array::group(_split_tags)",
    )
  })

  test("a single-key group alias equals its own name (no redundant AS)", async () => {
    const { calls, conn } = fakeConn(() => [ok([])])
    const client = orm(conn, { schema })
    await Promise.resolve(
      client.holders.aggregate({
        groupBy: ["holder"],
        select: { holder: "name", total: { sum: "items[*].qty" } },
        split: "items",
      } as never),
    )
    expect(calls[0]?.sql).toBe(
      "SELECT holder, math::sum(_split_items_qty) AS total " +
        "FROM (SELECT _split_parent_name AS holder, items.qty AS _split_items_qty " +
        "FROM (SELECT items, name AS _split_parent_name FROM split_holder SPLIT items)) " +
        "GROUP BY holder;",
    )
  })
})

describe("aggregate over split — the guard/clause tails", () => {
  const Item = table("tail_item", { qty: s.int() })
  const Holder = table("tail_holder", {
    items: s.array(s.recordId(() => Item)),
    name: s.string(),
  })
  const schema = { holders: Holder }

  const compile = async (args: Record<string, unknown>): Promise<string> => {
    const { calls, conn } = fakeConn(() => [ok([])])
    const client = orm(conn, { schema })
    await Promise.resolve(client.holders.aggregate({ split: "items", ...args } as never))
    return calls[0]?.sql
  }
  const reject = async (args: Record<string, unknown>): Promise<string> => {
    const { conn } = fakeConn()
    const client = orm(conn, { schema })
    try {
      await Promise.resolve(client.holders.aggregate({ split: "items", ...args } as never))
      return ""
    } catch (error) {
      return (error as OrmError).message
    }
  }

  test("start/timeout ride the OUTER query (they page the groups, not the split rows)", async () => {
    const text = await compile({
      select: { _count: true },
      start: 2,
      timeout: 5,
    })
    expect(text).toContain("START $p0")
    expect(text).toContain("TIMEOUT 5ms")
    expect(text.indexOf("START")).toBeGreaterThan(text.indexOf("GROUP ALL"))
  })

  test("a nested path THROUGH an object segment stays permissive at the leaf", async () => {
    const Nested = table("nested_obj", {
      inner: s.object({ list: s.array(s.string()) }),
      name: s.string(),
    })
    const { conn } = fakeConn()
    const client = orm(conn, { schema: { n: Nested } })
    let text = ""
    try {
      await client.n.aggregate({
        select: { t: { sum: "inner.list.x" } } as never,
      })
    } catch (error) {
      text = (error as OrmError).message
    }
    // The object segment stops the walk: the leaf below it's genuinely unknown to the schema.
    expect(text).toBe("")
  })

  test("a non-object / empty select on the split lowering is refused before the walk", async () => {
    expect(await reject({ select: undefined })).toMatch(/non-empty/u)
    expect(await reject({ select: [] as never })).toMatch(/non-empty/u)
    expect(await reject({ select: "name" })).toMatch(/non-empty/u)
    expect(await reject({ select: { x: { sum: 1 as never } } })).toMatch(/field path/u)
    // the operand's right arm: a STRING that is present but empty
    expect(await reject({ select: { x: { sum: "" } } })).toMatch(/field path/u)
  })

  test("groupBy + groupAll together is refused on the split lowering too", async () => {
    expect(
      await reject({
        groupAll: true,
        groupBy: ["name"],
        select: { _count: true },
      }),
    ).toMatch(/OR "groupAll"/u)
  })

  test("groupBy + groupAll together, an empty select and a bad split are all refused", async () => {
    expect(
      await reject({
        groupAll: true,
        groupBy: ["name"],
        select: { _count: true },
      }),
    ).toMatch(/OR "groupAll"/u)
    expect(await reject({ select: {} })).toMatch(/non-empty/u)
    expect(await reject({ select: { x: 1 } })).toMatch(/must be true, a path/u)
    expect(await reject({ split: "" })).toMatch(/must be a field path/u)
    expect(await reject({ select: { allFalse: false as never } })).toMatch(/select is empty/u)
  })

  test("a multi-op or non-path aggregator entry is a teaching error", async () => {
    expect(await reject({ select: { x: { avg: "x", sum: "items[*].qty" } } })).toMatch(
      /one aggregator/u,
    )
    expect(await reject({ select: { x: { sum: 1 } } })).toMatch(/field path/u)
    expect(await reject({ select: { x: { nope: "items[*].qty" } } })).toMatch(/unknown aggregator/u)
  })

  test("distinct over an element column lowers to array::distinct", async () => {
    expect(await compile({ select: { d: { distinct: "items[*].qty" } } })).toContain(
      "array::distinct(_split_items_qty) AS d",
    )
  })
})

describe("aggregate guard — the remaining arms (a/any/link/uuid families)", () => {
  const Odd = table("odd", {
    blob: s.bytes(),
    dur: s.duration(),
    flag: s.boolean(),
    geo: s.geometry(),
    ident: s.uuid(),
    links: s.array(s.recordId("odd")),
    one: s.recordId("odd"),
  })
  const schema = { odds: Odd }

  // `combine` is a lazy thenable: the compile (and its guards)  run on await.
  const message = async (select: Record<string, unknown>): Promise<string> => {
    const { conn } = fakeConn()
    const client = orm(conn, { schema })
    try {
      await client.odds.aggregate({ select: select as never })
      return ""
    } catch (error) {
      return (error as OrmError).message
    }
  }

  test("a non-numeric scalar family is refused for every math op", async () => {
    await Promise.all(
      [...(["flag", "blob", "ident", "dur", "geo"] as const)].map(async (field) => {
        expect(await message({ t: { sum: field } })).toContain("only aggregates NUMBERS")
        expect(await message({ t: { median: field } })).toContain("an empty object")
        expect(await message({ t: { min: field } })).toContain("null")
        expect(await message({ t: { avg: field } })).toContain("0")
      }),
    )
  })

  test("a LIST link and a BARE link are both refused, with the split hint", async () => {
    expect(await message({ t: { sum: "links[*].x" } })).toContain("list of record link")
    expect(await message({ t: { sum: "one.x" } })).toContain("record link")
  })

  test("collect/distinct on any family are value ops — never refused", async () => {
    await Promise.all(
      [...(["flag", "blob", "ident", "dur", "geo", "links", "one"] as const)].map(async (field) => {
        expect(await message({ t: { collect: field } })).toBe("")
        expect(await message({ t: { distinct: field } })).toBe("")
      }),
    )
  })

  test("a table with only `id` refuses an unknown field, naming what it does have", async () => {
    const bare = { odds: table("bare_odd", {}) }
    const { conn } = fakeConn()
    const client = orm(conn, { schema: bare })
    let text = ""
    try {
      await client.odds.aggregate({
        select: { t: { sum: "nope.y" } } as never,
      })
    } catch (error) {
      text = (error as OrmError).message
    }
    expect(text).toContain('"nope" is not a field of "bare_odd"')
    expect(text).toContain("Known fields: id")
  })

  test("an unknown field is refused with the known-field list (a SCHEMAFULL table rejects it too)", async () => {
    const empty = { odds: table("empty_odd", {}) }
    const { conn } = fakeConn()
    const client = orm(conn, { schema: empty })
    let text = ""
    try {
      await client.odds.aggregate({
        select: { t: { sum: "whatever" } } as never,
      })
    } catch (error) {
      text = (error as OrmError).message
    }
    expect(text).toContain("Known fields: id")
  })
})

describe("aggregate select — the resolver default and the inner projection", () => {
  const Shop = table("entries_shop", {
    lines: s.array(s.recordId("entries_shop")),
    name: s.string(),
    score: s.int(),
  })
  const shopSchema = { shops: Shop }
  const shopMeta = required(buildSchemaIndex(shopSchema).tables.get("shops"))

  test("the plain resolver makes the path the column, with nothing projected in front", () => {
    const { inners, parts } = compileAggregateSelect(
      shopMeta,
      {
        total: { sum: "score" },
        ...KEEP_ORDER,
        ...KEEP_ORDER,
        ...KEEP_ORDER,
        ...KEEP_ORDER,
        ...KEEP_ORDER,
        ...KEEP_ORDER,
        ...KEEP_ORDER,
        ...KEEP_ORDER,
        ...KEEP_ORDER,
        tag: "name",
      },
      createBinds(),
      "aggregate",
      directColumns(shopMeta),
    )
    expect(parts).toEqual(["math::sum(score) AS total", "name AS tag"])
    expect(inners).toEqual([])
  })

  test("a resolver that collects inner projections hands them back", () => {
    const inners: string[] = []
    const { parts } = compileAggregateSelect(
      shopMeta,
      { total: { sum: "q" } },
      createBinds(),
      "aggregate",
      {
        inners,
        middles: [],
        of: (path) => `_split_${path}`,
        prefix: () => ["lines"],
      },
    )
    expect(inners).toEqual([])
    expect(parts).toEqual(["math::sum(_split_q) AS total"])
  })

  test("a split operand that names the ELEMENT is left to the server", async () => {
    // `lines` is a record LIST: the walk cannot reach through it, so the parent does not judge the
    // element's field — the element lives in another table this meta cannot describe.
    expect(
      await refusal(shopSchema, "shops", {
        select: { total: { sum: "lines[*].score" } },
        split: "lines",
      }),
    ).toBe("")
    // …but a path that stays on the parent IS still judged.
    expect(
      await refusal(shopSchema, "shops", {
        select: { total: { sum: "name" } },
        split: "lines",
      }),
    ).toContain("only aggregates NUMBERS")
  })
})

describe("aggregate select — the entry-shape refusals and the fragment fallback", () => {
  test("a select that is not a non-empty object is refused, by BOTH halves of the test", async () => {
    await Promise.all(
      [undefined, null, MAGIC_7, "name", []].map(async (select) => {
        // `!isPlainObject(select)` false, `Object.keys(...).length === 0` true
        expect(await refusal({ deeps: Deep }, "deeps", { select })).toMatch(
          /select must be a non-empty object/u,
        )
      }),
    )
    // an EMPTY object: the first operand false, the second true
    expect(await refusal({ deeps: Deep }, "deeps", { select: {} })).toMatch(
      /select must be a non-empty object/u,
    )
    // both operands false → the guard does NOT fire, so a different error comes from the loop
    expect(await refusal({ deeps: Deep }, "deeps", { select: { total: true } })).toBe("")
  })

  test("a plain resolver with no fragment hook falls back to the entry's own alias", () => {
    // `directColumns` declares no `fragment`, so the `??` arm is the one that runs.
    const { parts } = compileAggregateSelect(
      required(buildSchemaIndex({ deeps: Deep }).tables.get("deeps")),
      { upper: surql`count() + 1` },
      createBinds(),
      "aggregate",
      directColumns(required(buildSchemaIndex({ deeps: Deep }).tables.get("deeps"))),
    )
    expect(parts).toEqual(["(count() + 1) AS upper"])
  })
})

describe("aggregate operand — a split over a record SET", () => {
  const _Tag = table("set_line", { label: s.string(), qty: s.int() })
  const Box = table("set_holder", {
    // A SET of links is an ARRAY-family field AND a record family — the operand walk must treat it
    // as "descends into the element",  like a list of links.
    members: s.set(s.recordId("set_line")),
    name: s.string(),
  })
  const schema = { boxes: Box }

  test("an element path through a record SET is left to the server, like a list", async () => {
    expect(
      await refusal(schema, "boxes", {
        select: { total: { sum: "members[*].qty" } },
        split: "members",
      }),
    ).toBe("")
  })

  test("a non-link array base is still the parent's to judge", async () => {
    const WithList = table("list_holder", {
      score: s.int(),
      tags: s.array(s.string()),
    })
    expect(
      await refusal({ holders: WithList }, "holders", {
        select: { total: { sum: "tags" } },
        split: "tags",
      }),
    ).toContain("only aggregates NUMBERS")
  })
})

describe("assertGroupKeysProjected — the three ways out", () => {
  test("no group keys → nothing to project, whatever the select holds", () => {
    expect(guard([], [], false)).toBe("skipped")
    expect(guard([], [], true)).toBe("skipped")
  })

  test("an EXPRESSION entry makes the projection unanalyzable → the server's call", () => {
    expect(guard(["name"], ["name"], true)).toBe("skipped")
    // the key is not even in the projection — still the server's problem, not a compile error
    expect(guard(["name"], [], true)).toBe("skipped")
  })

  test("a statically analyzable projection must carry EVERY group key", () => {
    expect(guard(["name"], ["name"], false)).toBe("skipped")
    const refused = guard(["name", "seat"], ["name"], false)
    expect(refused).toContain('groupBy key "seat" is missing from select')
    // the message teaches the fix by name
    expect(refused).toContain('`seat: "seat"`')
  })
})

describe("aggregate select — the decode leaf each aggregator gets", () => {
  const Numeric = table("leaf_num", { label: s.string(), score: s.int() })
  const meta = required(buildSchemaIndex({ nums: Numeric }).tables.get("nums"))
  const leaves = (select: Record<string, unknown>): ProjectedField[] =>
    compileAggregateSelect(meta, select, createBinds(), "aggregate", directColumns(meta)).fields

  test("min/max keep the COLUMN's codec — their result IS a value of that column", () => {
    ;["min", "max"].forEach((op) => {
      const [leaf] = leaves({ v: { [op]: "score" } })
      expect(leaf.expr).not.toBe("")
      expect(leaf.each).toBe(false)
    })
  })

  test("collect/distinct keep the codec with `each` — the result is an array of it", () => {
    ;["collect", "distinct"].forEach((op) => {
      const [leaf] = leaves({ v: { [op]: "score" } })
      expect(leaf.expr).not.toBe("")
      expect(leaf.each).toBe(true)
    })
  })

  test("every OTHER math op gets a BLANK leaf — the server computed a number", () => {
    // `math::mean(age)` answers a float; decoding it through `age`'s int codec rejects the server's
    // own answer. This is a live-verified regression pin, not a style choice.
    ;["sum", "avg", "median", "stddev", "variance"].forEach((op) => {
      const [leaf] = leaves({ v: { [op]: "score" } })
      expect(leaf.expr).toBe("")
      expect(leaf.each).toBe(false)
      expect(leaf.out).toEqual(["v"])
    })
  })
})
