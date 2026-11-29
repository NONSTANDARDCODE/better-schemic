# Decisions — ambiguous choices made autonomously

| # | Question | Decision | Rationale / reversal |
|---|---|---|---|
| D1 | Which branch? | `perf/size-aot-tests`, created from `main` @ `36f4303`; never push to `main`, never publish, never bump. | User's protocol. |
| D2 | Install third-party bundle skills? | No. Read all candidates in full; they target Metro/Rspack apps. Created `bundle-size-library` under `docs/perf/skills/` and registered it in `skills-lock.json` (`sourceType: "local"`, source path `./docs/perf/skills/bundle-size-library`). `skills experimental_install --dry-run` resolves it correctly. | See `SKILLS-REVIEW.md`. |
| D3 | Turn `surrealdb` / `zod` into peers to shrink Bundlephobia? | No. Keep the single-copy dependency promise. Attack reachable code instead. | Reversible later as a breaking change if numbers justify it; needs a migration guide. |
| D4 | Weaken or delete failing tests? | Never. A failing test after a change is a bug in the change. | User's protocol. |
| D5 | Benchmark database? | Disposable in-memory/embedded SurrealDB only; no `.env` credentials or real URLs. | User's protocol. |
| D6 | Accept a size regression for AOT or perf? | Report both numbers; keep the default that preserves zero behavior/API change, expose the faster/bigger path as opt-in. | User's priority order. |
| D7 | Baseline gate status | Green before any change: typecheck 452 files / 88.64s; 2309 tests / 141 files / 17620 expects / 14.04s; lint 375 files / 38.32s; knip 0 errors (17 configuration hints only). | Recorded in `/tmp/opencode/gate-*.log`, reproducible with the command block in `PROGRESS.md`. |
| D8 | Benchmark database | Disposable Docker `surrealdb/surrealdb:v3.2.2` on `ws://127.0.0.1:18000`, memory backend, no `--rm` (the first run with `--rm` died during the 100k seed and hung the harness). | ORM emits 3.x SurrealQL (`type::record(s"t", …)`); v2.2.2 rejects it. No credentials, URLs or data from `.env`. |
| D9 | Published sourcemaps | Excluded from the tarball via `files: ["lib", "src", "LICENSE", "!lib/**/*.map"]`; still generated locally. | 65% tarball reduction with no runtime change. If stack-trace mapping becomes part of the product contract, publish maps in a separate package instead. |
| D10 | Build splitting | Enabled globally in `scripts/build.ts`. | -75% published JS; bin smoke-tested. Reversible by flipping one line. |
| D11 | `sideEffects` after splitting | Declare the specific `lib/chunk-*.js` that calls `registerDriver` (currently `chunk-pt1ejnc2.js`), not `./lib/chunk-*.js`. | Marking all chunks removed the consumer's ability to tree-shake and cost +30% gzip on `s`/`table`. `bun run verify:pack` fails if the registration chunk is not declared. |
| D12 | Add an `aot` export condition / precompiled `.aot.ts` files? | No (this branch). | `bun compile --library` emits `.aot.ts` with `TS2315: BoundQuery is not generic` against `surrealdb@2.2.2`. Shipping them would break `bun check --aot` for consumers; AOT from source is proven instead. |
