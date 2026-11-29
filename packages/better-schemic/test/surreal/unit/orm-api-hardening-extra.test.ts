/* eslint-disable functional/no-loop-statements, @typescript-eslint/no-magic-numbers, @typescript-eslint/explicit-function-return-type -- the catalog under test is a table of HTTP status literals; the loops assert each row; mock methods mirror untyped SDK shapes. */
// Behavioral goldens for API edges that had no dedicated test: the full error catalog, empty
// operands, deep logical nesting, identifier injection, connection lifecycle and raw query.
import { describe, expect, test } from "bun:test"

import { buildClient, orm } from "../../../src/surreal/orm/client"
import { createBinds } from "../../../src/surreal/orm/compiler/shared"
import { compileWhere } from "../../../src/surreal/orm/compiler/where"
import {
  isSerializationFailure,
  OrmError,
  type OrmErrorCode,
} from "../../../src/surreal/orm/errors"
import { terminate } from "../../../src/surreal/orm/execute"
import { buildSchemaIndex, schema } from "../../../src/surreal/orm/schema"
import { s, table } from "../../../src/surreal/pure"
import { required } from "../../required"

const User = table("user", {
  active: s.boolean(),
  age: s.int(),
  name: s.string(),
  tags: s.array(s.string()),
})
const schemaDef = schema({ users: User })
const index = buildSchemaIndex(schemaDef)
const meta = required(index.tables.get("users"))

function compile(where: unknown): { sql: string | undefined; vars: Record<string, unknown> } {
  const binds = createBinds()
  return { sql: compileWhere(where, binds, { meta }), vars: binds.vars }
}

const STATUS: readonly (readonly [OrmErrorCode, number])[] = [
  ["AssertionFailed", 400],
  ["ClauseNotSupported", 400],
  ["CreateOnlyViolation", 403],
  ["CursorDirectionConflict", 400],
  ["CursorTiebreakerRequired", 400],
  ["DatabaseError", 500],
  ["HavingUnsupported", 400],
  ["NotAuthenticated", 401],
  ["ParseError", 400],
  ["PermissionDenied", 403],
  ["PluginError", 500],
  ["PolicyDenied", 403],
  ["PolicyRequired", 403],
  ["RecordAlreadyExists", 409],
  ["RecordNotFound", 404],
  ["RepositoryNotFound", 404],
  ["ResultNotFound", 404],
  ["ReturnNotSupported", 400],
  ["SchemaInvalid", 500],
  ["SerializationFailure", 409],
  ["TenantRequired", 403],
  ["TenantViolation", 403],
  ["TransactionAlreadyActive", 409],
  ["TransactionRollback", 409],
  ["UniqueTargetRequired", 400],
  ["UnknownField", 400],
  ["UnsafeDisabled", 403],
  ["UnsafeMutation", 403],
  ["UnsupportedCapability", 501],
  ["ValidationError", 400],
  ["WriteConflict", 409],
]

describe("OrmError catalog", () => {
  test("every error code maps to its documented default HTTP status", () => {
    for (const [code, status] of STATUS) expect(new OrmError(code, "x").status).toBe(status)
  })

  test("isSerializationFailure matches only that code", () => {
    expect(isSerializationFailure(new OrmError("SerializationFailure", "x"))).toBe(true)
    expect(isSerializationFailure(new OrmError("WriteConflict", "x"))).toBe(false)
    expect(isSerializationFailure(new Error("plain"))).toBe(false)
  })

  test("compiler guards attach field to the error", () => {
    try {
      compile({ age: { bogus: 1 } })
      throw new Error("expected a guard error")
    } catch (error) {
      expect(error).toBeInstanceOf(OrmError)
      expect((error as OrmError).code).toBe("ValidationError")
      expect((error as OrmError).field).toBe("age")
    }
  })
})

describe("where compiler — empty operands and deep nesting", () => {
  test("in with an empty array binds [] instead of special-casing", () => {
    expect(compile({ name: { in: [] } })).toEqual({ sql: "name IN $p0", vars: { p0: [] } })
  })

  test("notIn with an empty array binds []", () => {
    expect(compile({ name: { notIn: [] } })).toEqual({ sql: "name NOT IN $p0", vars: { p0: [] } })
  })

  test("large in arrays stay bound, never interpolated", () => {
    const values = Array.from({ length: 5000 }, (_, i) => `u${i}`)
    const out = compile({ name: { in: values } })
    expect(out.sql).toBe("name IN $p0")
    expect(out.vars.p0).toEqual(values)
  })

  test("four-level AND/OR/NOT keeps explicit parens and bind order", () => {
    const out = compile({
      AND: [
        { OR: [{ NOT: { active: true } }, { age: { gte: 18 } }] },
        { OR: [{ name: "x" }, { name: { not: { contains: "y" } } }] },
      ],
    })
    expect(out.sql).toBe(
      "((NOT (active = $p0) OR age >= $p1) AND (name = $p2 OR NOT (name CONTAINS $p3)))",
    )
    expect(Object.keys(out.vars)).toEqual(["p0", "p1", "p2", "p3"])
  })

  test("hostile field names are escaped, not spliced", () => {
    const out = compile({ "a;b':(DROP)": 1 })
    expect(out.sql).toBe("⟨a;b':(DROP)⟩ = $p0")
    expect(out.vars.p0).toBe(1)
  })
})

describe("connection lifecycle and raw query", () => {
  test("managed close() calls the SDK once; BYO close() is a no-op", async () => {
    let closes = 0
    const sdk = {
      close: (): Promise<void> => {
        closes += 1
        return Promise.resolve()
      },
      query: () => ({ responses: () => Promise.resolve([{ result: [], status: "OK" }]) }),
    }
    const managed = buildClient(sdk as never, schemaDef, true, {})
    await managed.close()
    expect(closes).toBe(1)

    const byo = orm(sdk as never, { schema: schemaDef })
    await byo.close()
    expect(closes).toBe(1)
  })

  test("client.query returns the first statement's rows and forwards vars", async () => {
    let captured: Record<string, unknown> | undefined
    const conn = {
      close: () => Promise.resolve(),
      query: (_sql: string, vars?: Record<string, unknown>) => {
        captured = vars
        return Promise.resolve([[{ slug: "a" }], [{ other: 1 }]])
      },
    }
    const client = orm(conn as never, { schema: schemaDef })
    const rows = await client.query<{ slug: string }>("SELECT * FROM user WHERE id = $id", {
      id: 1,
    })
    expect(rows).toEqual([{ slug: "a" }])
    expect(captured).toEqual({ id: 1 })
  })

  test("terminate is idempotent for a trailing semicolon and trims whitespace", () => {
    expect(terminate("  RETURN 1;  ")).toBe("RETURN 1;")
    expect(terminate("RETURN 1;")).toBe("RETURN 1;")
  })
})
