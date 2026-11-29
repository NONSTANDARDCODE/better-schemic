#!/usr/bin/env bun
/* eslint-disable functional/no-loop-statements -- each mode runs a fixed number of timed iterations. */
/**
 * Measure the AOT fixture against a DISPOSABLE SurrealDB (no .env credentials).
 *
 *   docker run -d --name sc-bench-db -p 18000:8000 \
 *     surrealdb/surrealdb:v3.2.2 start --user root --pass root --bind 0.0.0.0:8000 memory
 *   bun scripts/aot-measure.ts
 *
 * Writes docs/perf/aot-results.json (medians + binary sizes). Env: SC_BENCH_URL.
 */
import { statSync, writeFileSync } from "node:fs"
import path from "node:path"

const ROOT = path.join(import.meta.dir, "..")
const BIN_DIR = process.env.SC_AOT_BIN_DIR ?? "/tmp/opencode"
const JIT = path.join(BIN_DIR, "aot-jit")
const AOT = path.join(BIN_DIR, "aot-native")
const ENTRY = "fixtures/aot-app/main.ts"

function run(cmd: string[]): void {
  const proc = Bun.spawnSync(cmd, { cwd: ROOT, stderr: "ignore", stdout: "ignore" })
  if (proc.exitCode !== 0) throw new Error(`${cmd.join(" ")} failed`)
}

type Result = {
  binaryBytes?: number
  cpuMs: number
  deleted: unknown
  mode: string
  rows: unknown
  rssKb: number
  wallMs: number
}
const median = (xs: number[]): number =>
  [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0

function main(): void {
  run(["bun", "compile", ENTRY, "--no-aot", "--outfile", JIT])
  run(["bun", "compile", ENTRY, "--aot", "--outfile", AOT])
  const modes: [string, string[], number | undefined][] = [
    ["bun run (source JIT)", ["bun", "run", ENTRY], undefined],
    ["bun run --aot (source)", ["bun", "run", "--aot", ENTRY], undefined],
    ["compile --no-aot (binary)", [JIT], statSync(JIT).size],
    ["compile --aot (binary)", [AOT], statSync(AOT).size],
  ]
  const results: Result[] = []
  for (const [mode, cmd, binaryBytes] of modes) {
    const walls: number[] = []
    const cpus: number[] = []
    const rss: number[] = []
    const outputs = new Set<string>()
    for (let i = 0; i < 15; i++) {
      const started = performance.now()
      const proc = Bun.spawnSync(cmd, { cwd: ROOT, stderr: "ignore", stdout: "pipe" })
      walls.push(performance.now() - started)
      const line = proc.stdout.toString().trim().split("\n").at(-1) ?? "{}"
      const parsed = JSON.parse(line) as {
        cpuMs: number
        deleted: number
        rows: number
        rssKb: number
      }
      cpus.push(parsed.cpuMs)
      rss.push(parsed.rssKb)
      outputs.add(`${parsed.deleted}/${parsed.rows}`)
    }
    const result: Result = {
      binaryBytes,
      cpuMs: median(cpus),
      deleted: [...outputs],
      mode,
      rows: outputs.size,
      rssKb: median(rss),
      wallMs: median(walls),
    }
    results.push(result)
    console.log(`${mode}: ${result.wallMs.toFixed(1)} ms / ${result.rssKb} KB RSS`)
  }
  const file = path.join(ROOT, "docs/perf/aot-results.json")
  writeFileSync(file, `${JSON.stringify(results, null, 2)}\n`)
  console.log(`wrote ${file}`)
}

main()
