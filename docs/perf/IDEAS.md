# Ideas — size / AOT / perf / tests

Status: `proposed` → `tried` → `kept` | `discarded`. Always record the measured number.

| # | Idea | Status | Number | Reason / next step |
|---|---|---|---|---|
| I1 | Exclude sourcemaps from the published tarball | **kept** | tarball 4.47 → 1.55 MiB (-65%), unpacked 17.5 → 6.3 MiB; with splitting also applied: 0.92 MiB / 3.57 MiB | Maps still generated locally; `files` uses `"!lib/**/*.map"`. Zero behavior change. |
| I2 | `splitting: true` in `scripts/build.ts` | **kept** | JS 3.47 → 0.88 MiB (-75%); authoring `s`/`table` gzip 17.7 → 12.5 KiB (-29%), ORM 89.8 → 86.9 KiB (-3%); CLI `--help` works; 25 entries → 53 files | Shared chunks; packed fixture still to be verified. |
| I3 | Separate CLI package (self-contained bin) | proposed | CLI entry 395 KiB JS + 1.21 MiB map; `commander` + `magicast` are CLI-only | Breaking change to package layout; keep as late opt-in, not in this branch. |
| I4 | ORM imports `../core` barrel → import `../core/client` directly | **kept** | ORM ext gzip 89.8 → 86.9 KiB (-3%); jiti/magicast/cli-kit strings gone from `lib/orm/index.js` | New bundle-purity regression test. |
| I5 | Correct `sideEffects`: add `src/surreal/orm/client.ts` (`asyncDisposable` on prototype) | proposed | not measured yet | Correctness first; may retain more code — measure. |
| I6 | Eager `fn` catalog (493 lines of factory calls at import) | proposed | not measured yet | `fn` is imported by authoring; lazy accessor could cut cold import, but changes object identity/keys. Only if measured ≥1% size or ≥3% cold import. |
| I7 | `export * as z from "zod"` in root barrel | proposed | not measured yet | Hypothesis for the ~68 kB common floor in every export; try named re-exports / `zod/mini` opt-in subpath with parity tests. |
| I8 | SDK value re-exports (`BoundQuery`, `Table`, `Surreal`, …) from authoring | proposed | not measured yet | Bundlephobia shows SDK values at 21.8 kB each; authoring re-exports the SDK root. Keep API; test if subpath imports shrink without changing identity. |
| I9 | Third-party bundle skills | **discarded** | n/a | All candidates target Metro/Rspack web apps, not a Bun ESM library. See `SKILLS-REVIEW.md`. Created local `bundle-size-library` skill instead. |
| I10 | Make `surrealdb`/`zod` peerDependencies | **discarded** | n/a | `AGENTS.md`: single copy required for `instanceof`; Bundlephobia's number would drop but the consumer's real bundle would not. Documented in `DECISIONS.md`. |
| I12 | Round-2 re-measurement after logger fix + 23 new tests | **kept (no change)** | `s`/`table` 12.5 KiB ext gzip unchanged; ORM 86.9 → 87.0 KiB (+0.1%); tarball 0.92 MiB unchanged | Below the 1% discard threshold. No further size change accepted in round 2. |
| I11 | Publish unbundled ESM (preserve modules) so consumers tree-shake Zod/SDK per module | **discarded** | `s` bundle: 54.0 KiB min external / 579.0 KiB min included, versus 42.3 / 567.5 KiB with the current split build | esbuild cannot DCE the top-level `s`/registry object literals across preserved modules; splitting performs better. Experiment in `/tmp/opencode/unbundled-exp.ts`, no repo change. |
