#!/usr/bin/env bun
/* eslint-disable functional/no-loop-statements -- the benchmark harness is intentionally imperative; combinators would change the measurements. */
/**
 * ORM performance harness against a disposable SurrealDB (Docker, in-memory).
 * No credentials from .env: the default endpoint is a throwaway local container.
 *
 * Usage:
 *   docker run -d --rm --name sc-bench-db -p 18000:8000 \
 *     surrealdb/surrealdb:v3.2.2 start --user root --pass root --bind 0.0.0.0:8000 memory
 *   bun scripts/perf-bench.ts
 *
 * Env: SC_BENCH_URL (default ws://127.0.0.1:18000), SC_BENCH_USER/PASS (default root/root).
 */
import { RecordId, Surreal } from "surrealdb"

import { orm } from "../packages/better-schemic/src/surreal/orm/client"
import { schema } from "../packages/better-schemic/src/surreal/orm/schema"
import { s, table } from "../packages/better-schemic/src/surreal/pure"

const ENDPOINT = process.env.SC_BENCH_URL ?? "ws://127.0.0.1:18000"
const USER = process.env.SC_BENCH_USER ?? "root"
const PASS = process.env.SC_BENCH_PASS ?? "root"
const NS = "bench"
const DB = "bench"
const TABLE = "perf_user"
const SMALL = 1000
const LARGE = 100_000

const User = table(TABLE, {
  active: s.boolean(),
  age: s.int(),
  name: s.string(),
  tags: s.array(s.string()),
})
const schemaDef = schema({ users: User })

type Sample = {
  iterations: number
  median: number
  name: string
  opsPerSecond: number
  p95: number
  p99: number
  rawMs?: number
  roundTrips: number
}

function percentile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0
}

async function bench(
  name: string,
  fn: () => Promise<unknown>,
  iterations: number,
  trips = 1,
  reset?: () => Promise<unknown>,
): Promise<Sample> {
  for (let i = 0; i < 3; i++) {
    if (reset) await reset()
    await fn()
  }
  const samples: number[] = []
  for (let i = 0; i < iterations; i++) {
    if (reset) await reset()
    const started = performance.now()
    await fn()
    samples.push(performance.now() - started)
  }
  samples.sort((a, b) => a - b)
  const median = percentile(samples, 0.5)
  return {
    iterations,
    median,
    name,
    opsPerSecond: 1000 / median,
    p95: percentile(samples, 0.95),
    p99: percentile(samples, 0.99),
    roundTrips: trips,
  }
}

async function main(): Promise<void> {
  const db = new Surreal()
  await db.connect(ENDPOINT)
  await db.signin({ password: PASS, username: USER })
  await db.query(`DEFINE NAMESPACE IF NOT EXISTS ${NS}`)
  await db.use({ namespace: NS })
  await db.query(`DEFINE DATABASE IF NOT EXISTS ${DB}`)
  await db.use({ database: DB, namespace: NS })
  await db.query(`DEFINE TABLE IF NOT EXISTS ${TABLE} SCHEMALESS PERMISSIONS FULL`)
  await db.query(`DEFINE INDEX IF NOT EXISTS perf_age ON ${TABLE} COLUMNS age`)

  // One round-trip per operation: execute.ts joins all statements into ONE script and calls
  // conn.query once (verified by the SQL-preview goldens). A wrapper would lose the SDK overloads.
  const versionInfo = await db.version()
  const serverVersion = versionInfo.version
  const client = orm(db, { schema: schemaDef })

  const seed = async (count: number): Promise<void> => {
    await db.query(`DELETE ${TABLE}`)
    for (let offset = 0; offset < count; offset += 2000) {
      const rows = Array.from({ length: Math.min(2000, count - offset) }, (_, i) => ({
        active: i % 2 === 0,
        age: 18 + (i % 60),
        name: `user ${offset + i}`,
        tags: ["a", "b"],
      }))
      await db.query(`INSERT INTO ${TABLE} $rows RETURN NONE`, { rows })
    }
  }

  const samples: Sample[] = []
  await seed(SMALL)
  console.log(`[perf] seeded ${SMALL} rows`)
  const anchor = new RecordId(TABLE, 1)
  const reset = (): Promise<unknown> => db.query(`DELETE ${TABLE}`)

  samples[samples.length] = await bench(
    "findUnique(id)",
    () => client.users.findUnique({ where: { id: anchor } }),
    30,
  )
  samples[samples.length] = await bench(
    "findFirst(active)",
    () => client.users.findFirst({ where: { active: true } }),
    30,
  )
  samples[samples.length] = await bench(
    "findMany(where+order+limit)",
    () =>
      client.users.findMany({ limit: 25, orderBy: { age: "desc" }, where: { age: { gt: 30 } } }),
    30,
  )
  samples[samples.length] = await bench(
    "count(active)",
    () => client.users.count({ where: { active: true } }),
    30,
  )
  samples[samples.length] = await bench(
    "create",
    () => client.users.create({ data: { active: true, age: 42, name: "new", tags: [] } }),
    30,
    1,
    reset,
  )
  samples[samples.length] = await bench(
    "createMany(100)",
    () =>
      client.users.createMany({
        data: Array.from({ length: 100 }, (_, i) => ({
          active: true,
          age: 20 + i,
          name: `bulk ${i}`,
          tags: [],
        })),
      }),
    20,
    1,
    reset,
  )
  samples[samples.length] = await bench(
    "update(age)",
    () => client.users.updateMany({ data: { age: 44 }, where: { name: "user 1" } }),
    30,
    1,
    reset,
  )
  samples[samples.length] = await bench(
    "delete(id)",
    () =>
      client.users
        .create({ data: { active: true, age: 1, name: "to delete", tags: [] } })
        .then((created) => client.users.delete({ where: { id: created.id } })),
    20,
    2,
    reset,
  )

  // Client-side cost of compiling a realistic read: no connection involved.
  const compileSamples: number[] = []
  for (let i = 0; i < 1000; i++) {
    const started = performance.now()
    client.users
      .findMany({ limit: 25, orderBy: { age: "desc" }, where: { age: { gt: 30 } } })
      .toSQL()
    compileSamples.push(performance.now() - started)
  }
  compileSamples.sort((a, b) => a - b)

  await seed(LARGE)
  console.log(`[perf] seeded ${LARGE} rows`)
  samples[samples.length] = await bench(
    "findMany@100k(limit 25)",
    () => client.users.findMany({ limit: 25, where: { age: { gt: 30 } } }),
    20,
  )
  samples[samples.length] = await bench(
    "count@100k",
    () => client.users.count({ where: { active: true } }),
    10,
  )

  const lines: string[] = [
    "# ORM performance baseline",
    "",
    `Generated ${new Date().toISOString()} against ${ENDPOINT} (disposable SurrealDB ${serverVersion}). Bun ${Bun.version}.`,
    "",
    "| Scenario | iterations | median ms | p95 ms | p99 ms | ops/s | round-trips/op |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...samples.map(
      (x) =>
        `| ${x.name} | ${x.iterations} | ${x.median.toFixed(3)} | ${x.p95.toFixed(3)} | ${x.p99.toFixed(3)} | ${x.opsPerSecond.toFixed(0)} | ${x.roundTrips} |`,
    ),
    "",
    `Compile-only (client-side SQL generation, 1000 runs): median ${percentile(compileSamples, 0.5).toFixed(4)} ms, p95 ${percentile(compileSamples, 0.95).toFixed(4)} ms.`,
    "",
  ]
  const file = new URL("../docs/perf/BASELINE-PERF.md", import.meta.url)
  await Bun.write(file, lines.join("\n"))
  console.log(lines.join("\n"))
  await db.close()
}

await main()
