/* eslint-disable @typescript-eslint/no-magic-numbers, @typescript-eslint/no-unused-expressions, write-good-comments/write-good-comments -- Compile-time assertions only; `void` expressions check types without runtime work. */
/** TYPE assertions for the AI API and the M21 result shapes. Checked by `bun check`. */
import { describe, it } from "node:test"

import { z } from "zod"

import { s, table } from "../../../src/surreal"
import {
  createAiCatalog,
  createAiPolicy,
  createAiRegistry,
  createAiTool,
  defineProcedure,
} from "../../../src/surreal/orm/ai"
import type { Client } from "../../../src/surreal/orm/client"

const User = table("user", {
  active: s.boolean(),
  age: s.int(),
  embedding: s.array(s.number()).$hnsw({ dimension: 3 }),
  name: s.string(),
})
declare const client: Client<{ users: typeof User }>

void describe("AI API types", () => {
  void it("catalog, policy and registry are typed from declarations", () => {
    const catalog = createAiCatalog({ users: User }, { expose: ["users"] })
    const policy = createAiPolicy({ limit: 10, readOnly: true })
    const procedure = defineProcedure({
      input: z.object({ name: z.string() }),
      name: "save",
      run: (input) => ({ id: input.name }),
    })
    const tool = createAiTool(procedure)
    const registry = createAiRegistry([tool])
    catalog.version
    policy.limit
    registry.names
  })

  void it("prepared reads keep the projected row type", () => {
    const prepared = client.users.findMany({ select: { id: true, name: true } }).prepare("by-name")
    const promise: Promise<{ id: unknown; name: string }[]> = prepared.execute({ name: "Ada" })
    void promise
  })

  void it("client.batch resolves to a positional tuple", async () => {
    const [rows, count] = await client.batch(
      client.users.findMany({ select: { name: true } }),
      client.users.count(),
    )
    const name: string = rows[0]?.name ?? ""
    const total: number = count
    name
    total
  })

  void it("search results carry per-source scores", async () => {
    const rows = await client.users.search({
      embedding: [0.1, 0.2, 0.3],
      fuse: { method: "rrf" },
      query: "Ada",
      sources: {
        ann: { field: "embedding", kind: "ann" },
        bm25: { field: "name", kind: "bm25" },
      },
    })
    const score: number = rows[0]?.bm25_score ?? 0
    const ann: number = rows[0]?.ann_score ?? 0
    score
    ann
  })

  void it("callback selects infer their projected shape", async () => {
    const rows = await client.users.findMany({
      select: (u) => ({ id: u.id, name: u.name }),
    })
    const name: string | undefined = rows[0]?.name
    name
  })
})
