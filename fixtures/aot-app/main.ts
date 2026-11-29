import { Surreal } from "surrealdb"

import { orm } from "../../packages/better-schemic/src/surreal/orm/client"
import { schema } from "../../packages/better-schemic/src/surreal/orm/schema"
import { softDelete } from "../../packages/better-schemic/src/surreal/plugins/soft-delete"

import { schemaDef } from "./schema"

const endpoint = process.env.SC_BENCH_URL ?? "ws://127.0.0.1:18000"

async function main(): Promise<void> {
  const db = new Surreal()
  await db.connect(endpoint)
  await db.signin({ password: "root", username: "root" })
  await db.query("DEFINE NAMESPACE IF NOT EXISTS aot_app")
  await db.use({ namespace: "aot_app" })
  await db.query("DEFINE DATABASE IF NOT EXISTS aot_app")
  await db.use({ database: "aot_app", namespace: "aot_app" })
  await db.query("DEFINE TABLE IF NOT EXISTS aot_user SCHEMALESS PERMISSIONS FULL")
  await db.query("DEFINE TABLE IF NOT EXISTS aot_post SCHEMALESS PERMISSIONS FULL")
  await db.query("DELETE aot_user")

  const client = orm(db, { plugins: [softDelete()], schema: schema(schemaDef) })
  const created = await client.users.create({ data: { active: true, age: 37, name: "AOT" } })
  const rows = await client.users.findMany({ limit: 5, where: { name: "AOT" } })
  const deleted = await client.users.deleteMany({ where: { name: "AOT" } })
  const usage = process.resourceUsage()
  console.log(
    JSON.stringify({
      cpuMs: usage.userCPUTime + usage.systemCPUTime,
      deleted: deleted.count,
      rows: rows.length,
      rssKb: usage.maxRSS,
    }),
  )
  created
  await db.close()
}

await main()
