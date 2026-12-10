/* eslint-disable bun:test/no-disabled-tests, write-good-comments/write-good-comments -- The skip is the opt-in signal; comments record live-probe facts. */
/**
 * DDL + aggregate fixtures against a REAL embedded SurrealDB engine.
 *
 * Skipped in the normal gate (the native addon is an opt-in CI dependency); the `compat` CI job
 * installs @surrealdb/node-native 3.3.x and 4.x and runs this file against both. The assertions
 * are deliberately version-neutral: they encode the behaviour BOTH lines must keep — a FLEXIBLE
 * JSON column accepts undeclared object keys, and a split aggregate flattens each element to a
 * scalar before applying math::* to it.
 */
import { afterAll, describe, expect, test } from "bun:test"
import {
  type ConnectionState,
  ConnectionUnavailableError,
  type DriverContext,
  type EngineEvents,
  Features,
  type LiveMessage,
  Publisher,
  type RequestOptions,
  RpcEngine,
  type RpcRequest,
  Surreal,
  type Uuid,
} from "surrealdb"
import { z } from "zod"

import { emitTable } from "../../../src/surreal/ddl"
import { compileAggregate } from "../../../src/surreal/orm/compiler/aggregate"
import { createBinds } from "../../../src/surreal/orm/compiler/shared"
import { buildSchemaIndex } from "../../../src/surreal/orm/schema"
import { s, table } from "../../../src/surreal/pure"
import { surql } from "../../../src/surreal/surql-tag"

type NativeHandle = {
  execute(data: Uint8Array): Promise<Uint8Array>
  free(): Promise<void>
}
type NativeCtor = {
  connect(endpoint: string): Promise<NativeHandle>
}
type CompatConnection = {
  close(): Promise<void>
  readonly db: Surreal
  readonly version: string
}

async function* emptyLiveQuery(): AsyncGenerator<LiveMessage> {
  await Promise.resolve()
  yield* []
}

/** The native addon speaks the same RPC envelope as the SDK's Node engine — see @surrealdb/node. */
class NativeRpcEngine extends RpcEngine {
  readonly features = new Set([Features.LiveQueries])
  private readonly publisher = new Publisher<EngineEvents>()
  private handle: NativeHandle | undefined
  private active = false

  constructor(
    context: DriverContext,
    private readonly native: NativeCtor,
  ) {
    super(context)
  }

  open(state: ConnectionState): void {
    this.active = true
    this._state = state
    void this.initialize(state)
  }

  ready(version?: string): void {
    if (version !== undefined) this._version = version
  }

  async close(): Promise<void> {
    this.active = false
    this._state = undefined
    await this.handle?.free()
    this.handle = undefined
    this.publisher.publish("disconnected")
  }

  subscribe<K extends keyof EngineEvents>(
    event: K,
    listener: (...payload: EngineEvents[K]) => void,
  ): () => void {
    return this.publisher.subscribe(event, listener)
  }

  liveQuery(_id: Uuid): AsyncIterable<LiveMessage> {
    return emptyLiveQuery()
  }

  async send<Method extends string, Params extends undefined | unknown[], Result>(
    request: RpcRequest<Method, Params>,
    _options?: RequestOptions,
  ): Promise<Result> {
    if (!this.active || this.handle === undefined) throw new ConnectionUnavailableError()
    const id = this._context.uniqueId()
    const payload = this._context.codecs.cbor.encode({ id, ...request })
    const response = await this.handle.execute(payload)
    return this._context.codecs.cbor.decode<Result>(response)
  }

  private async initialize(state: ConnectionState): Promise<void> {
    try {
      this.handle = await this.native.connect(state.url.toString())
      this.publisher.publish("connected")
    } catch (error) {
      this.publisher.publish("error", error instanceof Error ? error : new Error(String(error)))
    }
  }
}

/** `undefined` = addon absent; the file then runs a single skipped placeholder test. */
async function openNative(required: boolean): Promise<CompatConnection | undefined> {
  let loaded: { SurrealNodeEngine?: NativeCtor }
  try {
    // Non-literal so type-checking (and bundlers) never treat the optional addon as a dependency.
    const specifier = "@surrealdb/node-native"
    loaded = await import(specifier)
  } catch (error) {
    if (required) {
      throw new Error("@surrealdb/node-native is required by the compatibility CI job", {
        cause: error,
      })
    }
    return undefined
  }
  const native = loaded.SurrealNodeEngine
  if (native === undefined) {
    if (required) throw new Error("@surrealdb/node-native did not export SurrealNodeEngine")
    return undefined
  }

  const db = new Surreal({
    engines: { mem: (context): NativeRpcEngine => new NativeRpcEngine(context, native) },
  })
  await db.connect("mem://")
  const versionResult = await db.version()
  const version = versionResult.version
  await db.use({ database: "compat", namespace: "compat" })
  return {
    close: async (): Promise<void> => {
      await db.close()
    },
    db,
    version,
  }
}

/** The last statement's rows, with the SDK's per-statement envelope unpacked. */
function rowsOf(response: unknown): unknown[] {
  const list = response as unknown[]
  if (!Array.isArray(list)) return []
  const last = list.at(-1)
  if (Array.isArray(last)) return last
  if (
    last === undefined ||
    last === null ||
    typeof last !== "object" ||
    !Object.hasOwn(last, "result")
  )
    return []
  const result = (last as { result?: unknown }).result
  return Array.isArray(result) ? result : []
}

const connection = await openNative(process.env.SURREAL_COMPAT_REQUIRED === "1")

if (connection === undefined) {
  test.skip("SurrealDB native compatibility (install @surrealdb/node-native to run)", () =>
    undefined)
} else {
  const compat = connection
  describe(`SurrealDB ${compat.version} — DDL + aggregate compatibility`, () => {
    test("s.json()/jsonValue()/looseRecord() emit FLEXIBLE and accept undeclared keys", async () => {
      const T = table("json_compat", {
        id: z.string(),
        json: s.json(),
        loose: s.looseRecord(z.string(), z.number()),
        parsed: s.jsonValue<{ a: number }>(),
      })
      const ddl = emitTable(T)
      expect(ddl).toContain("TYPE string | number | bool | null | array<any> | object FLEXIBLE;")
      expect(ddl).toContain("DEFINE FIELD loose ON TABLE json_compat TYPE object FLEXIBLE;")

      await compat.db.query(ddl)
      const created = rowsOf(
        await compat.db.query(
          `CREATE json_compat CONTENT { json: { chave: 1 }, parsed: "{\\"a\\":1}", loose: { chave: 1 } }`,
        ),
      )
      expect(created).toHaveLength(1)
      const row = created[0] as { json: { chave: number }; loose: { chave: number } }
      expect(row.json.chave).toBe(1)
      expect(row.loose.chave).toBe(1)
    })

    test("split aggregate flattens the element into a scalar before math::*", async () => {
      const Order = table("ord", {
        customer: s.string(),
        products: s.array(s.object({ price: s.number(), quantity: s.number() })),
      })
      const index = buildSchemaIndex({ orders: Order })
      const meta = index.tables.get("orders")
      if (meta === undefined) throw new Error("orders table metadata was not built")

      const { sql } = compileAggregate(
        meta,
        {
          groupBy: ["customer"],
          select: {
            customer: "customer",
            qty: { sum: "products[*].quantity" },
            revenue: { sum: surql`products.quantity * products.price`.as<number>() },
          },
          split: "products",
        },
        createBinds(),
        "aggregate",
        { index },
      )
      expect(sql).toContain("products.quantity AS _split_products_quantity")
      expect(sql).toContain(
        "FROM (SELECT products, customer AS _split_parent_customer FROM ord SPLIT products)",
      )

      await compat.db.query(emitTable(Order))
      await compat.db.query(
        `CREATE ord CONTENT { customer: "Ana", products: [{ quantity: 2, price: 3.5 }, { quantity: 4, price: 5.5 }] }`,
      )
      const aggregated = rowsOf(await compat.db.query(sql))
      expect(aggregated).toEqual([{ customer: "Ana", qty: 6, revenue: 29 }])
    })

    test("a wrong math::* operand is still SILENT on 3.3.x and 4.x (the guard's premise)", async () => {
      const result = rowsOf(await compat.db.query(`SELECT math::sum(nope) AS x FROM ord GROUP ALL`))
      expect(result).toEqual([{ x: 0 }])
    })

    afterAll(async () => {
      await compat.close()
    })
  })
}
