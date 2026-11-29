import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { describe, expect, test } from "bun:test"

/**
 * The authoring entry must stay BUNDLE-CLEAN: importing `s.*` may not drag the DDL emitter, the
 * diff/migration engine or the CLI into an app bundle. When the driver was a separate package,
 * the package boundary enforced this for free — inside ONE package, the `exports` map is the
 * boundary left, so it needs a test.
 */
const PKG = path.resolve(import.meta.dir, "../../..")

/** Build a probe that imports `named` from `entry` and report the SOURCE FILES the bundle pulled in. */
async function bundledSources(entry: string, named: string): Promise<string[]> {
  const dir = mkdtempSync(path.join(tmpdir(), "sc-bundle-"))
  try {
    const probe = path.join(dir, "probe.ts")
    writeFileSync(
      probe,
      `import { ${named} } from ${JSON.stringify(entry)};\n` + `export const used = ${named};\n`,
    )
    const result = await Bun.build({
      entrypoints: [probe],
      format: "esm",
      metafile: true,
      // The package's own deps stay external — we are asking WHICH OF OUR FILES pull them in.
      packages: "external",
      target: "node",
    })
    if (!result.success || !result.metafile)
      throw new Error(`bundle failed: ${result.logs.map((l) => l.message).join("; ")}`)
    return Object.keys(result.metafile.inputs).map((p) => path.resolve(p))
  } finally {
    rmSync(dir, { force: true, recursive: true })
  }
}

describe("bundle purity — the authoring entry stays side-effect-free", () => {
  test("importing `s.*` pulls NEITHER the DDL emitter NOR the diff engine NOR the CLI", async () => {
    const sources = await bundledSources(path.join(PKG, "src/index.ts"), "table")
    const engine = sources.filter(
      (p) =>
        p.includes("/src/surreal/ddl.ts") ||
        p.includes("/src/surreal/driver/") ||
        p.includes("/src/core/cli-kit/") ||
        p.includes("/src/cli/"),
    )
    expect(engine).toEqual([])
    // …and the authoring surface IS there (the test would pass vacuously otherwise).
    expect(sources.some((p) => p.endsWith("/src/surreal/pure.ts"))).toBe(true)
  })

  test("the `/driver` engine entry DOES pull the emitter (the split is real)", async () => {
    const sources = await bundledSources(path.join(PKG, "src/driver.ts"), "emitTable")
    expect(sources.some((p) => p.endsWith("/src/surreal/ddl.ts"))).toBe(true)
  })

  test("importing `orm` pulls the neutral client but NOT the CLI kit (jiti/magicast/fs)", async () => {
    const sources = await bundledSources(path.join(PKG, "src/orm/index.ts"), "orm")
    const tooling = sources.filter((p) => p.includes("/src/core/cli-kit/"))
    expect(tooling).toEqual([])
    expect(sources.some((p) => p.endsWith("/src/core/client-base.ts"))).toBe(true)
    expect(sources.some((p) => p.endsWith("/src/core/client.ts"))).toBe(false)
    const bundle = await Bun.build({
      entrypoints: [path.join(PKG, "src/orm/index.ts")],
      format: "esm",
      packages: "external",
      target: "node",
    })
    const code = bundle.success ? await bundle.outputs[0]?.text() : ""
    expect(code).not.toContain("jiti")
    expect(code).not.toContain("magicast")

    // The published build uses splitting: a shared chunk must not reintroduce the CLI kit.
    const split = await Bun.build({
      entrypoints: [path.join(PKG, "src/orm/index.ts")],
      format: "esm",
      packages: "external",
      splitting: true,
      target: "node",
    })
    const chunks = split.success
      ? await Promise.all(split.outputs.map((output) => output.text()))
      : []
    const splitCode = chunks.join("\n")
    expect(splitCode).not.toContain("jiti")
    expect(splitCode).not.toContain("magicast")
    expect(splitCode).not.toContain("cli-kit")
  })
})
