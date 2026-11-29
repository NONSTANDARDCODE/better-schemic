# Bun AOT migration log

## Toolchain

- Bun `1.4.6-canary.1+e58549b9c` (AOT is experimental; pin this version for AOT jobs).
- `bun compile --help` exposes `--aot`, `--no-aot`, `--library`, `--explain`, `--explain=guards`,
  `--trim`, `--trim-locales`, `--no-compile-function-source`, `--aot-order`,
  `--aot-record-order`, `--aot-harden`.
- Adapter: **library**, not app. We make the package compilable and prove it with
  `fixtures/aot-app/` (ORM + softDelete plugin + DDL against a disposable SurrealDB 3.2.2 at
  `ws://127.0.0.1:18000`).

## Fase 0 — source audit (read-only)

| Pattern | Where | Status |
|---|---|---|
| `eval` / `new Function` in `src/` | none (only doc comments in `aot.ts`, `plugin.ts`, kind registry) | OK |
| built-in prototype writes | none in library code; `asyncDisposable` writes a symbol on `ClientRuntime.prototype` (our own class) | OK |
| dynamic `import()` / `require()` | only tooling: `surreal/connection.ts`, `core/config.ts`, `core/cli-kit/schema.ts`, CLI engine | ORM/authoring path clean |
| `import.meta` | CLI/config only | ORM/authoring path clean |
| `process.versions` reads | none in `src/` | OK |
| top-level side effects | `registerDriver` (`surreal/driver.ts`), `globalThis` registries (`pure.ts`), `asyncDisposable` (`orm/client.ts`) | See `DECISIONS.md` |

## Checks

- `bun check --aot fixtures/aot-app/main.ts`: **0 errors**, 191 files / 68,938 lines.
  Warnings TS100058 (runtime-compiled RegExp) in `orm/ai/query.ts:118`, `pure.ts:163`,
  `pure.ts:5823`; plus 1 runtime RegExp in `surrealdb` and 12 in Zod. No suppression added —
  these are real dynamic patterns, not build blockers.
- `bun run --aot fixtures/aot-app/main.ts`: runs successfully; emits the same deterministic
  `{"deleted":1,"rows":1,...}` as JIT (the `cpuMs`/`rssKb` fields are expected to differ).
- `bun compile --aot` and `bun compile --no-aot`: both succeed. Build id `78d45963e18e0e1797db6b37b7c54577`.
- `bun test --aot packages/better-schemic/test/surreal/unit/orm-*.test.ts`: **1253 pass / 0 fail**, 4149 expects across 57 ORM files (405 ms). No ORM-specific divergences; the only mode-sensitive fields in the fixture are `cpuMs`/`rssKb`, which are expected to differ.
- `bun test --aot` (full suite): **2331 pass / 2 fail** (17.19s). Both failures are known compiler divergences, green under plain `bun test` and **not** changed/weakened here:
  1. `cli generate` — `sc compile` via jiti cannot load generated config files from disk under AOT (`TS100064`-class dynamic `import()`; documented in Annex A4 of the playbook).
  2. `seed (folder of named scripts)` — `with { type: "text" }` imports are rejected by `bun test --aot` (`TS100159`).
  Recommended AOT gate for consumers: `bun check --aot` + the ORM subset (`bun run test:aot`); keep CLI/config/asset-loader suites on plain `bun test`.

## `bun compile --library` / `aot` export condition (known limitation)

`bun compile --library packages/better-schemic/src/index.ts --outdir /tmp/lib-aot` succeeds for the
JS + `.d.ts` tree but warns:

> the `.aot.ts` files that `--aot` compiles a package from are left out: they have type errors, the
> first at `index.aot.ts:28376:54: TS2315: Type 'BoundQuery' is not generic.`

The generated AOT header assumes a generic `BoundQuery<T>`, but the installed `surrealdb@2.2.2`
declares it non-generic. We therefore **did not add an `aot` export condition** to `package.json`:
pointing consumers at artifacts that fail `bun check --aot` would be a regression. The library is
AOT-compilable from source (proved by the fixture); shipping precompiled `.aot.ts` files is blocked
on the SDK/compiler type mismatch. Tracked as a follow-up, not silently shipped.

## Measurements (median of 15 runs)

| Mode | Wall ms | CPU µs | RSS KB | Binary |
|---|---:|---:|---:|---:|
| `bun run` (source JIT) | 164.0 | 133,204 | 47,504 | n/a |
| `bun run --aot` (source; recompiles each run) | 10,075.4 | 14,693,425 | 455,760 | n/a |
| `bun compile --no-aot` (binary) | 124.4 | 85,802 | 39,592 | 151.7 MiB |
| `bun compile --aot` (binary) | **56.2** | **15,609** | **33,664** | **80.3 MiB** |

AOT binary vs source JIT: **-66% wall, -88% CPU, -29% RSS, -47% binary size vs --no-aot**. Regenerate with `bun scripts/aot-measure.ts` (starts from a disposable server — see the script header).
`bun run --aot` is not a fair runtime comparison: it performs the AOT compile on every invocation.
Differential output (`deleted`/`rows`) is identical in all four modes.

## `bun compile --explain`

- 191 modules bundled in ~657 ms; **5,426 slow-path causes** not shown (20 printed).
- Top untyped files: `surreal/pure.ts` 28.2% typed (340/1,205 accesses), `orm/decode.ts` 15.6%
  (39/250), `orm/compiler/mutate.ts` 39.1% (125/319), `orm/logger/logger.ts` 37.7% (106/281),
  `orm/reads.ts` 34.1% (83/243).
- Causes: `unknown-object` (mostly SDK/row values) and `unknown-callee` in `orm/ai/query.ts:178`.
- Recommendation: for AOT services, type the hydration boundary (`decode.ts`) first. Kept as a
  documented follow-up rather than a risky rewrite during this branch.

## Rollback

`bun compile --no-aot` (or plain `bun run`) keeps JIT semantics. No library source was changed for
AOT compatibility in this branch.
