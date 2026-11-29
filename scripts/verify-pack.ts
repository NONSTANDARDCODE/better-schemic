#!/usr/bin/env bun
/* eslint-disable functional/no-loop-statements -- install/import checks are intentionally sequential. */
/** Pack the runtime, install it in a clean directory, and exercise every published subpath + bin. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const ROOT = path.join(import.meta.dir, "..")
const PKG = path.join(ROOT, "packages", "better-schemic")
const TMP = mkdtempSync(path.join(tmpdir(), "sc-verify-pack-"))
const SUBPATHS: readonly string[] = [
  ".",
  "./zod",
  "./zod/core",
  "./driver",
  "./connection",
  "./query",
  "./logger",
  "./aot",
  "./plugin",
  "./orm",
  "./plugins/rules",
  "./plugins/zod",
  "./plugins/timestamps",
  "./plugins/soft-delete",
  "./plugins/hard-delete",
  "./plugins/create-only",
  "./plugins/policy",
  "./otel",
  "./plugins/tenant",
  "./config",
  "./core",
  "./core/driver",
  "./authoring",
  "./testing",
  "./package.json",
]

function run(cmd: string[], cwd: string): string {
  const proc = Bun.spawnSync(cmd, { cwd, stderr: "pipe", stdout: "pipe" })
  if (proc.exitCode !== 0) throw new Error(`${cmd.join(" ")} failed:\n${proc.stderr.toString()}`)
  return proc.stdout.toString()
}

function main(): void {
  const tarball = run(["npm", "pack", "--ignore-scripts", "--pack-destination", TMP], PKG)
    .trim()
    .split("\n")
    .at(-1)
  if (!tarball) throw new Error("npm pack returned no tarball")
  const fixture = path.join(TMP, "consumer")
  mkdirSync(fixture, { recursive: true })
  run(
    [
      "npm",
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      path.join(TMP, tarball),
      "@opentelemetry/api@1.10.0",
    ],
    fixture,
  )

  // The registerDriver side effect now lives in a shared chunk after splitting. Keep the published
  // sideEffects list honest: the manifest must declare that chunk, or bundlers may drop it.
  const installed = path.join(fixture, "node_modules/better-schemic")
  const registered = [...new Bun.Glob("lib/chunk-*.js").scanSync(installed)].find((file) =>
    /registerDriver\w*\(surrealDriver/u.test(readFileSync(path.join(installed, file), "utf8")),
  )
  if (registered) {
    const manifest = JSON.parse(readFileSync(path.join(installed, "package.json"), "utf8")) as {
      sideEffects?: string[]
    }
    const declared = manifest.sideEffects?.some((entry) =>
      registered.endsWith(entry.replace(/^\.\//u, "")),
    )
    if (!declared) throw new Error(`registration chunk ${registered} is not in sideEffects`)
  }

  const maps = [
    ...new Bun.Glob("**/*.map").scanSync(path.join(fixture, "node_modules/better-schemic")),
  ]
  if (maps.length > 0) throw new Error(`published tarball still contains ${maps.length} sourcemaps`)

  for (const subpath of SUBPATHS) {
    const specifier = subpath === "." ? "better-schemic" : `better-schemic/${subpath.slice(2)}`
    const code =
      subpath === "./package.json"
        ? `const m = await import(${JSON.stringify(specifier)}); if (!m.default.name) throw new Error("no name")`
        : `const m = await import(${JSON.stringify(specifier)}); if (Object.keys(m).length === 0) throw new Error("empty module")`
    run(["bun", "-e", code], fixture)
    console.log(`[pack] ${specifier}: ok`)
  }

  const help = run(
    ["bun", path.join(fixture, "node_modules/better-schemic/lib/cli/index.js"), "--help"],
    fixture,
  )
  if (!help.includes("better-schemic"))
    throw new Error("CLI --help did not run from the packed tarball")
  console.log("[pack] CLI --help: ok")

  rmSync(TMP, { force: true, recursive: true })
}

main()
