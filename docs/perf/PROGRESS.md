# Performance / size / AOT — progress

Branch: `perf/size-aot-tests` (from `main` @ `36f4303`). No push to `main`, no publish, no version bump.

## Phase 0 — orientation (in progress)

- [x] Branch created.
- [x] Read `AGENTS.md`, `package.json` (both packages), `build.config.ts`, `scripts/build.ts`,
      `bunfig.toml`, `tsconfig.json`, `knip.json`, `skills-lock.json`, `CHANGELOG.md`, `ROADMAP.md`.
- [x] Skill search: see `SKILLS-REVIEW.md`. Decision: no third-party skill applies to a Bun-built
      library; create local `bundle-size-library` skill with the measured procedure.
- [x] Baseline gate green: typecheck 452 files (88.64s); 2309 tests / 141 files (14.04s); lint 375 files (38.32s); knip 0 errors (17 configuration hints). Logs: `/tmp/opencode/gate-{typecheck,test,lint,knip}.log`.
- [x] Architecture map from the explore agent (see `ARCHITECTURE.md` next commit). Key findings: authoring barrel is clean, ORM pulls the neutral core barrel (incl. cli-kit) via `src/surreal/orm/client.ts:14`; two top-level side effects (`registerDriver`, `asyncDisposable`); `fn` catalog allocated eagerly.
- [ ] Baseline size matrix (Fase 1A) + cold import timings → `BASELINE.md`.
- [ ] Baseline perf harness (Fase 1B) with disposable SurrealDB.
- [ ] Baseline coverage + mutation score (Fase 1C).

## Decisions log (short)

| # | Decision | Why |
|---|---|---|
| D1 | Work on a dedicated branch, commits per logical change with numbers in the body. | User's protocol. |
| D2 | Do not install any third-party bundle skill yet. | All candidates target Metro/Rspack/web app entry chunks; our target is an ESM library consumed by bundlers and Bun AOT. See `SKILLS-REVIEW.md`. |
| D3 | Keep `surrealdb` and `zod` as runtime dependencies. | `AGENTS.md`: single copy required for `instanceof`; SDK classes are part of the public API. Optimize *what is loaded*, not the dependency declaration. |

## Metrics

Filled after each commit; see `BASELINE.md` and `REPORT.md`.
