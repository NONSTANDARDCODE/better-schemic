/* eslint-disable @typescript-eslint/no-magic-numbers, @typescript-eslint/no-unused-vars -- Compile-time assertions use declared client values and fixture numbers; no runtime work. */
/** TYPE assertions for the API proposals — checked by `bun check`, no runtime. */
import { describe, it } from "node:test"

import { s, table } from "../../../src/surreal"
import type { Client } from "../../../src/surreal/orm/client"

const Account = table("account", {
  age: s.int(),
  email: s.string(),
  handle: s.string(),
}).index("account_email", ["email"], { unique: true })

declare const client: Client<{ accounts: typeof Account }>

void describe("findUnique pins a unique target at compile time", () => {
  void it("accepts id, a single UNIQUE field and a two-field composite target", () => {
    void client.accounts.findUnique({ where: { id: "account:1" } })
    void client.accounts.findUnique({ where: { email: "a@b.dev" } })
    void client.accounts.findUnique({ where: { email: "a@b.dev", handle: "a" } })
  })

  void it("rejects a single non-unique field", () => {
    // @ts-expect-error — age has no UNIQUE index
    void client.accounts.findUnique({ where: { age: 30 } })
  })

  void it("exposes client-side execution controls and row helpers on reads", () => {
    const rows = client.accounts.findMany().signal(new AbortController().signal).requestTimeout(5)
    void rows.val()
    void rows.at(-1)
    void client.accounts.findFirst().retry({ attempts: 2 }).throw()
  })
})
