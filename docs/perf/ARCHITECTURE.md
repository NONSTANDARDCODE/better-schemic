# Architecture map for perf work (from the Fase 0 read-only audit)

## Authoring entry

`src/index.ts` → `export * from "./surreal"` + `export * as z from "zod"`.

`src/surreal/index.ts` imports at runtime:
- SDK root values: `BoundQuery`, `escapeIdent`, `surql`, `Table`; re-exports the SDK value surface
  (`Surreal`, `RecordId`, `DateTime`, `Duration`, `Decimal`, `Uuid`, `Geometry`, `Table`, `Range`,
  `BoundQuery`, `StringRecordId`, `RecordIdRange`).
- `./fn` (eager 493-line builtin catalog), `./frag`, `./pure`, `./surql/render`, `../core/authoring`.
- No DDL/diff/CLI/engine import. `pure.ts` (5994 lines) holds `s`, `table`, `relation`, every
  `defineX` and `Def` class plus the three `globalThis`-backed registries.

Top-level effects in the authoring chain: three `globalSingleton(Symbol.for(...), WeakMap)` calls in
`pure.ts:66-96`. No `eval`/`new Function`, no `z.registry`, no static blocks, no fs, no dynamic import.

## Tooling / side effects

- `src/surreal/driver.ts:16` — `registerDriver(surrealDriver)` (the only registration effect in `src/`).
- `src/surreal/orm/client.ts:503` — `asyncDisposable(ClientRuntime.prototype)` (not currently in
  `package.json > sideEffects`).
- `src/core/driver/driver.ts:378` — `globalThis[Symbol.for("better-schemic.driverRegistry")] ??= new Map()`.

## Barrels that matter

- `src/surreal/orm/index.ts` — ~30 eager named re-exports (AI, API, auth, admin, raw, transaction,
  search, semantic, logger renderers, graph …). `import { orm } from "better-schemic/orm"` loads all.
- `src/core/index.ts` — broad named barrel including `cli-kit/{config,diff,filter,merge,meta,pager,
  schema,style}`. Imported at runtime by `src/surreal/orm/client.ts:14` (`asyncDisposable`,
  `OrmClientBase`) → **jiti/fs/magicast reachable from ORM**.
- `src/driver.ts` → `src/surreal/driver.ts` → CLI engine/introspect/pull/scaffold/struct + DDL.

## ORM hot paths

- Clients: `src/surreal/orm/client.ts` (`ClientRuntime`, lazy delegate getters at 201-210, `buildClient`).
- Delegates: `src/surreal/orm/delegate.ts:389` builds operations twice (runtime + compile-only `$sql`);
  `wrapOperations` at 450 is identity when there are no transforms.
- Where compiler: `src/surreal/orm/compiler/where.ts` (964 lines).
- Hydration: `src/surreal/orm/decode.ts` (`decodeRows:34`, `decodeFull:444`, `decodeFastArray:587`);
  `starSchema` from `compiler/projection.ts:252` skips per-row Zod when all fields are decode-identical.
- Includes: `compiler/include/*` appends correlated subqueries/`FETCH` to the SAME SELECT — no N+1.
- Executor: `execute.ts:283` joins statements into ONE script and calls `conn.query` once.
- Logger: zero-overhead guards at `execute.ts:213` and `client.ts:85`.

## Tests / benchmarks

141 test files, 2309 tests, 17 `.assert.ts` type files. Relevant existing guards:
`test/surreal/unit/bundle-purity.test.ts` (asserts authoring does not pull DDL/diff/CLI/core-cli-kit).
No benchmark or perf script existed before this branch.

## Post-audit correction (M23)

This file is the Fase-0 snapshot. `src/surreal/orm/client.ts` now imports `core/client-base` (a
side-effect-free lifecycle seam) instead of the `core` barrel, so **`cli-kit`/jiti/fs/magicast are no
longer reachable from the ORM**. `test/surreal/unit/bundle-purity.test.ts` checks both the plain and
the `splitting: true` bundles; `scripts/verify-pack.ts` checks the packed artifact.
