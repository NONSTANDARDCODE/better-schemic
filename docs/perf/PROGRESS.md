# Performance / size / AOT — progress

Branch: `perf/size-aot-tests` (from `main` @ `36f4303`). No push to `main`, no publish, no version bump.

## Phase 0 — orientation (complete)

- [x] Branch created.
- [x] Read `AGENTS.md`, `package.json` (both packages), `build.config.ts`, `scripts/build.ts`,
      `bunfig.toml`, `tsconfig.json`, `knip.json`, `skills-lock.json`, `CHANGELOG.md`, `ROADMAP.md`.
- [x] Skill search: see `SKILLS-REVIEW.md`. Decision: no third-party skill applies to a Bun-built
      library; create local `bundle-size-library` skill with the measured procedure.
- [x] Baseline gate green: typecheck 452 files (88.64s); 2309 tests / 141 files (14.04s); lint 375 files (38.32s); knip 0 errors (17 configuration hints). Logs: `/tmp/opencode/gate-{typecheck,test,lint,knip}.log`.
- [x] Architecture map from the explore agent (see `ARCHITECTURE.md` next commit). Key findings: authoring barrel is clean, ORM pulls the neutral core barrel (incl. cli-kit) via `src/surreal/orm/client.ts:14`; two top-level side effects (`registerDriver`, `asyncDisposable`); `fn` catalog allocated eagerly.
- [x] `scripts/size-matrix.ts` (esbuild + Bun.build, deps included/external, min/gzip/brotli, pack stats, cold imports, metafile) → `BASELINE.md` + `size-baseline.json`. Baseline: 4.47 MiB tarball / 17.5 MiB unpacked / 421 files; ~132.5 KiB gzip for every authoring export, 205 KiB gzip for ORM.
- [x] `scripts/perf-bench.ts` written; disposable SurrealDB v3.2.2 in Docker on `ws://127.0.0.1:18000` (SDK 2.x cannot create ORM SQL against v2.2.2 — `type::record(s"t", …)` is 3.x syntax; documented).
- [x] Baseline perf numbers → `BASELINE-PERF.md` (harness re-run with per-iteration reseed and live server-version detection).
- [x] Baseline coverage + mutation score (Fase 1C): **not reintroduced** — `ROADMAP.md` records that coverage/mutation gates were deliberately removed; `bun test` (unit + PBT + fuzz) + `bun check` remain the gate. Added 23 behavioral tests instead (8 hardening + 7 security/edge + 2 logger redaction + 2 plugin triples + 4 API verbs).
- [x] Round 1 re-analysis: discarded unbundled ESM (54.0/579.0 KiB vs 42.3/567.5 KiB), discovered and fixed a real logger redaction leak, added injection/unicode/typed-value goldens.
- [x] Fase 2 first changes staged (not yet measured post-change): published tarball excludes sourcemaps; `splitting: true`; ORM imports `core/client` directly.

## Decisions log (short)

| # | Decision | Why |
|---|---|---|
| D1 | Work on a dedicated branch, commits per logical change with numbers in the body. | User's protocol. |
| D2 | Do not install any third-party bundle skill yet. | All candidates target Metro/Rspack/web app entry chunks; our target is an ESM library consumed by bundlers and Bun AOT. See `SKILLS-REVIEW.md`. |
| D3 | Keep `surrealdb` and `zod` as runtime dependencies. | `AGENTS.md`: single copy required for `instanceof`; SDK classes are part of the public API. Optimize *what is loaded*, not the dependency declaration. |

## Metrics

Filled after each commit; see `BASELINE.md` and `REPORT.md`.

## Final gate (after the review fixes)

- `bun check`: 460 files, 0 errors (154.52s).
- `bun test`: **2333 pass / 0 fail**, 17,736 expects, 143 files (6.65s) — +24 vs the 2309-test baseline.
- `bun lint --no-script --max-warnings 0`: 385 files, 0 problems (34.82s).
- `bun run knip`: exit 0 (configuration hints only).
- `bun test --aot` (ORM subset): 1253 pass / 0 fail, 4149 expects, 57 files. Full `bun test --aot`: 2331 pass / 2 fail — jiti config loading and `with { type: "text" }` imports (both green under plain `bun test`); documented in `AOT_MIGRATION.md`, no tests weakened.
- `bun run verify:pack`: all 25 published subpaths + CLI bin import/run from a clean npm install.
- `bun run perf`: 1k/100k rows on the live-detected SurrealDB 3.2.2; mutating scenarios reseed per iteration.

## Round 3 — adversarial review fixes (accepted)

An independent review found: the ORM still reached `cli-kit` through `core/client.ts` (fixed with
`core/client-base`), AOT numbers lacked a committed generator (`scripts/aot-measure.ts`), the perf
harness drifted with accumulated rows (reseed added; `update(age)` changed from 18.566 ms to
0.592 ms — a measurement correction, **not** a code optimization), the all-chunk `sideEffects`
wildcard cost +30% gzip on `s`/`table` (narrowed to the one registration chunk), and doc/test-count
drift. All fixed and re-measured; see `REPORT.md`.
