#!/usr/bin/env bun
/* eslint-disable functional/no-loop-statements -- the timing/DFS harness is intentionally imperative; combinators would change the measurements. */
/**
 * Reproducible size matrix for the published package.
 *
 * Two modes for every public export:
 *  - `included`: dependencies bundled (comparable to Bundlephobia's 634 kB / 157.3 kB).
 *  - `external`: dependencies external (measures the library's own code).
 *
 * Also records npm-pack sizes, file counts, cold-import medians and the esbuild metafile
 * import chains for the three light authoring exports (the ~68 kB floor investigation).
 *
 * Usage: bun scripts/size-matrix.ts [--no-build]
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { brotliCompressSync, gzipSync } from "node:zlib"

import { build, type Metafile } from "esbuild"

const ROOT = path.join(import.meta.dir, "..")
const PKG = path.join(ROOT, "packages", "better-schemic")
const DOCS = path.join(ROOT, "docs", "perf")
const TMP = mkdtempSync(path.join(tmpdir(), "sc-size-"))
/** `--out=after` writes `SIZE-AFTER.md` / `size-after.json`; other suffixes get `-<suffix>`. */
const SUFFIX = process.argv.find((arg) => arg.startsWith("--out="))?.slice(6) ?? ""
const jsonName =
  SUFFIX === "after" ? "size-after.json" : `size-baseline${SUFFIX ? `-${SUFFIX}` : ""}.json`
const mdName = SUFFIX === "after" ? "SIZE-AFTER.md" : `BASELINE${SUFFIX ? `-${SUFFIX}` : ""}.md`

/** Parse the pack manifest at the JSON boundary. */
function parsePackItems(text: string): PackItem[] {
  return JSON.parse(text) as PackItem[]
}

/** Parse the esbuild manifest at the JSON boundary. */
function parseEsbuildVersion(text: string): { version: string } {
  return JSON.parse(text) as { version: string }
}

type Mode = "external" | "included"
type Sizes = { brotli: number; gzip: number; min: number }
type Row = {
  bun: Record<Mode, Sizes>
  esbuild: Record<Mode, Sizes>
  name: string
  subpath: string
}
type PackStats = { byExt: Record<string, number>; files: number; tarball: number; unpacked: number }
type MetafileCause = { bytes: number; file: string }
type PackItem = {
  entryCount: number
  files: { path: string; size: number }[]
  size: number
  unpackedSize: number
}

const EXPORTS = [
  "AccessDef",
  "AnalyzerDef",
  "BearerAccessDef",
  "BoundQuery",
  "CallQuery",
  "DatabaseAccessDef",
  "DateTime",
  "Duration",
  "Decimal",
  "defineAccess",
  "defineSingleton",
  "defineView",
  "defineParam",
  "defineEvent",
  "defineSequence",
  "defineAnalyzer",
  "defineSeed",
  "defineFunction",
  "EventDef",
  "env",
  "FunctionDef",
  "formatForAssert",
  "Geometry",
  "isSecretRef",
  "isParamRef",
  "isRange",
  "JwtAccessDef",
  "NamespaceAccessDef",
  "objectFieldsRegistry",
  "ParamDef",
  "ParamRef",
  "RecordId",
  "RecordIdRange",
  "relation",
  "RelationDef",
  "range",
  "RecordAccessDef",
  "Range",
  "RecordIdField",
  "Surreal",
  "StringRecordId",
  "selectQuery",
  "surqlWith",
  "secret",
  "surql",
  "s",
  "SequenceDef",
  "Surql",
  "SystemView",
  "SField",
  "surrealTypeRegistry",
  "Table",
  "table",
  "TypedBoundQuery",
  "TableDef",
  "Uuid",
  "UnscopedAccessDef",
] as const

const SUBPATHS: readonly (readonly [string, string])[] = [
  [".", "src/index.ts"],
  ["./authoring", "src/authoring.ts"],
  ["./orm", "src/orm/index.ts"],
  ["./query", "src/query.ts"],
  ["./connection", "src/connection.ts"],
  ["./config", "src/config.ts"],
  ["./driver", "src/driver.ts"],
  ["./core", "src/core/index.ts"],
  ["./aot", "src/aot.ts"],
  ["./plugin", "src/plugin.ts"],
  ["./logger", "src/logger.ts"],
  ["./otel", "src/otel/index.ts"],
  ["./zod", "src/zod.ts"],
  ["./zod/core", "src/zod-core.ts"],
  ["./testing", "src/testing.ts"],
  ["./plugins/rules", "src/plugins/rules.ts"],
  ["./plugins/zod", "src/plugins/zod.ts"],
  ["./plugins/timestamps", "src/plugins/timestamps.ts"],
  ["./plugins/soft-delete", "src/plugins/soft-delete.ts"],
  ["./plugins/hard-delete", "src/plugins/hard-delete.ts"],
  ["./plugins/create-only", "src/plugins/create-only.ts"],
  ["./plugins/policy", "src/plugins/policy.ts"],
  ["./plugins/tenant", "src/plugins/tenant.ts"],
]

const REALISTIC: readonly (readonly [string, string])[] = [
  [
    "schema-only",
    `import { s, table } from ${JSON.stringify(path.join(PKG, "lib/index.js"))};\nexport const t = table("user", { email: s.string() });`,
  ],
  [
    "orm-full",
    `import { orm } from ${JSON.stringify(path.join(PKG, "lib/orm/index.js"))};\nexport const o = orm;`,
  ],
  [
    "orm+plugins",
    `import { orm } from ${JSON.stringify(path.join(PKG, "lib/orm/index.js"))};\nimport { softDelete } from ${JSON.stringify(path.join(PKG, "lib/plugins/soft-delete.js"))};\nexport const o = [orm, softDelete];`,
  ],
  [
    "connection",
    `import { surrealConnection } from ${JSON.stringify(path.join(PKG, "lib/connection.js"))};\nexport const c = surrealConnection;`,
  ],
  [
    "config",
    `import { defineConfig } from ${JSON.stringify(path.join(PKG, "lib/config.js"))};\nexport const c = defineConfig({});`,
  ],
  [
    "cli",
    `import * as cli from ${JSON.stringify(path.join(PKG, "lib/cli/index.js"))};\nglobalThis.__used = cli;`,
  ],
]

/** Resolve relative TS imports recursively and collect exported names for each entry. */
function resolveTs(entry: string): string {
  if (entry.endsWith(".ts")) return entry
  return existsSync(`${entry}.ts`) ? `${entry}.ts` : path.join(entry, "index.ts")
}

function exportNames(entry: string, seen = new Set<string>()): Set<string> {
  const abs = resolveTs(entry)
  if (seen.has(abs)) return new Set()
  seen.add(abs)
  if (!existsSync(abs)) return new Set()
  const names = new Set<string>()
  // Synchronous read keeps the DFS simple and deterministic (scripts, not hot paths).
  const text = readFileSync(abs, "utf8")
  const declaration =
    /\bexport\s+(?:declare\s+)?(?:abstract\s+)?(?:const|let|var|function|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gu
  const named = /\bexport\s*\{([^}]*)\}/gu
  const star = /\bexport\s+\*\s+(?:as\s+[A-Za-z_$][\w$]*\s+)?from\s+["']([^"']+)["']/gu
  for (const m of text.matchAll(declaration)) names.add(m[1])
  for (const m of text.matchAll(named)) {
    for (const part of m[1].split(",")) {
      const segments = part.trim().split(/\s+as\s+/u)
      const word = segments.at(-1) ?? ""
      if (/^[A-Za-z_$][\w$]*$/u.test(word)) names.add(word)
    }
  }
  for (const m of text.matchAll(star)) {
    const spec = m[1]
    if (spec.startsWith("."))
      for (const sub of exportNames(path.resolve(path.dirname(abs), spec), seen)) names.add(sub)
  }
  names.delete("")
  return names
}

function sizes(code: string | Uint8Array): Sizes {
  const raw = typeof code === "string" ? Buffer.from(code, "utf8") : Buffer.from(code)
  return {
    brotli: brotliCompressSync(raw).byteLength,
    gzip: gzipSync(raw).byteLength,
    min: raw.byteLength,
  }
}

async function esbuildSize(code: string, mode: Mode): Promise<{ meta: Metafile; sizes: Sizes }> {
  const result = await build({
    bundle: true,
    format: "esm",
    loader: { ".ts": "ts" },
    metafile: true,
    minify: true,
    outfile: path.join(TMP, "out.js"),
    packages: mode === "external" ? "external" : "bundle",
    platform: "node",
    stdin: { contents: code, loader: "ts", resolveDir: PKG, sourcefile: "probe.ts" },
    target: "es2022",
    write: false,
  })
  const output = result.outputFiles[0]
  const meta = result.metafile
  return { meta, sizes: sizes(output.contents) }
}

async function bunSize(code: string, mode: Mode): Promise<Sizes> {
  const probe = path.join(TMP, "probe.ts")
  writeFileSync(probe, code)
  const result = await Bun.build({
    entrypoints: [probe],
    format: "esm",
    minify: true,
    packages: mode === "external" ? "external" : "bundle",
    target: "node",
  })
  if (!result.success)
    throw new Error(`Bun.build failed: ${result.logs.map((l) => l.message).join("; ")}`)
  const output = result.outputs[0]
  return sizes(new Uint8Array(await output.arrayBuffer()))
}

function packStats(): PackStats {
  const proc = Bun.spawnSync(["npm", "pack", "--dry-run", "--ignore-scripts", "--json"], {
    cwd: PKG,
    stdout: "pipe",
  })
  const item = parsePackItems(proc.stdout.toString())[0]
  const byExt = new Map<string, number>()
  for (const file of item.files) {
    const ext = path.extname(file.path) || "other"
    byExt.set(ext, (byExt.get(ext) ?? 0) + file.size)
  }
  return {
    byExt: Object.fromEntries(byExt),
    files: item.entryCount,
    tarball: item.size,
    unpacked: item.unpackedSize,
  }
}

function coldImport(code: string): number {
  const samples: number[] = []
  for (let i = 0; i < 20; i++) {
    const started = performance.now()
    const proc = Bun.spawnSync(["bun", "-e", code], {
      cwd: PKG,
      stderr: "ignore",
      stdout: "ignore",
    })
    if (proc.exitCode !== 0) throw new Error(`cold import failed: ${code}`)
    samples.push(performance.now() - started)
  }
  samples.sort((a, b) => a - b)
  return Math.round(samples[10])
}

function metafileCauses(meta: Metafile): MetafileCause[] {
  const output = Object.values(meta.outputs)[0]
  return Object.entries(output.inputs)
    .map(([file, info]) => ({ bytes: info.bytesInOutput, file }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 25)
}

function kib(n: number): string {
  return `${(n / 1024).toFixed(1)} KiB`
}

async function main(): Promise<void> {
  if (!process.argv.includes("--no-build")) {
    const built = Bun.spawnSync(["bun", "run", "build"], {
      cwd: PKG,
      stdio: ["inherit", "inherit", "inherit"],
    })
    if (built.exitCode !== 0) throw new Error("build failed")
  }

  const owners = new Map<string, string>()
  for (const [subpath, source] of SUBPATHS) {
    for (const name of exportNames(path.join(PKG, source)))
      if (!owners.has(name)) owners.set(name, subpath)
  }

  const rows: Row[] = []
  for (const name of EXPORTS) {
    const subpath = owners.get(name)
    if (!subpath) {
      console.warn(`[size] no subpath found for ${name}`)
      continue
    }
    const code = `import { ${name} } from __SUBPATH__;\nglobalThis.__used = ${name};\n`
    const entry = path.join(PKG, "lib", subpath === "." ? "index.js" : `${subpath.slice(2)}.js`)
    const probe = code.replace("__SUBPATH__", JSON.stringify(entry))
    const [ei, ee, bi, be] = await Promise.all([
      esbuildSize(probe, "included"),
      esbuildSize(probe, "external"),
      bunSize(probe, "included"),
      bunSize(probe, "external"),
    ])
    rows.push({
      bun: { external: be, included: bi },
      esbuild: { external: ee.sizes, included: ei.sizes },
      name,
      subpath,
    })
    console.log(
      `[size] ${name.padEnd(24)} ${kib(ei.sizes.gzip).padStart(10)} incl / ${kib(ee.sizes.gzip).padStart(9)} ext`,
    )
  }

  const realistic = []
  for (const [name, statement] of REALISTIC) {
    const [i, e] = await Promise.all([
      esbuildSize(statement, "included"),
      esbuildSize(statement, "external"),
    ])
    realistic.push({
      coldImportMs: coldImport(statement),
      external: e.sizes,
      included: i.sizes,
      name,
    })
  }

  const pack = packStats()
  const light = ["s", "table", "surql", "defineFunction"]
  const metafiles: Record<string, MetafileCause[]> = {}
  const sourceMetafiles: Record<string, MetafileCause[]> = {}
  for (const name of light) {
    for (const [entry, target] of [
      [path.join(PKG, "lib/index.js"), metafiles],
      [path.join(PKG, "src/index.ts"), sourceMetafiles],
    ] as const) {
      const code = `import { ${name} } from ${JSON.stringify(entry)};\nglobalThis.__used = ${name};\n`
      const { meta } = await esbuildSize(code, "external")
      target[name] = metafileCauses(meta)
    }
  }

  const result = {
    bunVersion: Bun.version,
    esbuildVersion: parseEsbuildVersion(
      await Bun.file(path.join(ROOT, "node_modules", "esbuild", "package.json")).text(),
    ).version,
    exports: rows,
    generatedAt: new Date().toISOString(),
    metafiles,
    pack,
    realistic,
    sourceMetafiles,
  }
  writeFileSync(path.join(DOCS, jsonName), `${JSON.stringify(result, null, 2)}\n`)

  const lines: string[] = [
    "# Size baseline (reproducible)",
    "",
    `Generated ${result.generatedAt} with Bun ${result.bunVersion} / esbuild ${result.esbuildVersion}.`,
    "Re-run: `bun scripts/size-matrix.ts`. Every row is a one-line bundler entry importing one export.",
    "",
    "## Published package",
    "",
    `npm pack: **${kib(pack.tarball)}** tarball, **${kib(pack.unpacked)}** unpacked, ${pack.files} files.`,
    `By extension: ${Object.entries(pack.byExt)
      .sort((a, b) => b[1] - a[1])
      .map(([e, n]) => `${e} ${kib(n)}`)
      .join(" · ")}.`,
    "",
    "## Per-export matrix",
    "",
    "| Export | Subpath | esbuild incl (min / gzip / br) | esbuild ext (min / gzip / br) | Bun incl gzip | Bun ext gzip |",
    "| --- | --- | ---: | ---: | ---: | ---: |",
    ...rows.map(
      (r) =>
        `| ${r.name} | ${r.subpath} | ${kib(r.esbuild.included.min)} / ${kib(r.esbuild.included.gzip)} / ${kib(r.esbuild.included.brotli)} | ${kib(r.esbuild.external.min)} / ${kib(r.esbuild.external.gzip)} / ${kib(r.esbuild.external.brotli)} | ${kib(r.bun.included.gzip)} | ${kib(r.bun.external.gzip)} |`,
    ),
    "",
    "## Realistic consumers",
    "",
    "| Fixture | incl gzip | ext gzip | cold import (median of 20) |",
    "| --- | ---: | ---: | ---: |",
    ...realistic.map(
      (r) =>
        `| ${r.name} | ${kib(r.included.gzip)} | ${kib(r.external.gzip)} | ${r.coldImportMs} ms |`,
    ),
    "",
    "## Metafile — why the light exports are not light",
    "",
  ]
  for (const [label, table] of [
    ["published lib (pre-bundled)", metafiles],
    ["source (granular modules)", sourceMetafiles],
  ] as const) {
    lines.push(`### ${label}`, "")
    for (const [name, causes] of Object.entries(table)) {
      lines.push(`#### ${name}`, "", "| input | bytes in output |", "| --- | ---: |")
      for (const cause of causes)
        lines.push(`| ${cause.file.replace(PKG, "<pkg>")} | ${cause.bytes} |`)
      lines.push("")
    }
  }
  writeFileSync(path.join(DOCS, mdName), `${lines.join("\n")}\n`)
  rmSync(TMP, { force: true, recursive: true })
  console.log(`[size] wrote ${path.join(DOCS, mdName)}`)
}

await main()
