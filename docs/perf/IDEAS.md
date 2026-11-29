# Ideas — size / AOT / perf / tests

Status: `proposed` → `tried` → `kept` | `discarded`. Always record the measured number.

| # | Idea | Status | Number | Reason / next step |
|---|---|---|---|---|
| I1 | Publish without sourcemaps (or in a separate package) | proposed | tarball 4.47 → 1.6 MiB measured locally from the packed tarball; unpacked 17.5 → 7.2 MiB | Biggest single packaging win. Decide whether stack traces are a product contract. |
| I2 | `splitting: true` in `scripts/build.ts` | proposed | JS 3.47 → 0.83 MiB (-76%) in a local `Bun.build` experiment; 25 entries → 53 files (28 shared chunks) | Must prove bins + `exports` still work and re-run `bundle-purity` on the packed artifact. |
| I3 | Separate CLI package (self-contained bin) | proposed | CLI entry 395 KiB JS + 1.21 MiB map; `commander` + `magicast` are CLI-only | Breaking change to package layout; keep as late opt-in, not in this branch. |
| I4 | ORM imports `../core` barrel → import `../core/client` directly | proposed | not measured yet | Explore agent found `src/surreal/orm/client.ts:14` pulls jiti/fs/magicast tooling into ORM bundles. Prime size + AOT target. |
| I5 | Correct `sideEffects`: add `src/surreal/orm/client.ts` (`asyncDisposable` on prototype) | proposed | not measured yet | Correctness first; may retain more code — measure. |
| I6 | Eager `fn` catalog (493 lines of factory calls at import) | proposed | not measured yet | `fn` is imported by authoring; lazy accessor could cut cold import, but changes object identity/keys. Only if measured ≥1% size or ≥3% cold import. |
| I7 | `export * as z from "zod"` in root barrel | proposed | not measured yet | Hypothesis for the ~68 kB common floor in every export; try named re-exports / `zod/mini` opt-in subpath with parity tests. |
| I8 | SDK value re-exports (`BoundQuery`, `Table`, `Surreal`, …) from authoring | proposed | not measured yet | Bundlephobia shows SDK values at 21.8 kB each; authoring re-exports the SDK root. Keep API; test if subpath imports shrink without changing identity. |
| I9 | Third-party bundle skills | **discarded** | n/a | All candidates target Metro/Rspack web apps, not a Bun ESM library. See `SKILLS-REVIEW.md`. Created local `bundle-size-library` skill instead. |
| I10 | Make `surrealdb`/`zod` peerDependencies | **discarded** | n/a | `AGENTS.md`: single copy required for `instanceof`; Bundlephobia's number would drop but the consumer's real bundle would not. Documented in `DECISIONS.md`. |
