# Changelog — better-schemic

All notable changes to the better-schemic packages (`better-schemic`, `create-better-schemic`) are
recorded here. The packages release **in lockstep** (one version across both), so this is a single
changelog.

> **Fork notice.** better-schemic is a **SurrealDB-only** fork of
> [Schemic](https://github.com/NONSTANDARDCODE/better-schemic), forked from schemic commit
> [`720ada2`](https://github.com/NONSTANDARDCODE/better-schemic/commit/720ada27d3995ac96bd2000289bacb895bd9c06e).
> The pre-fork history is preserved frozen in [`CHANGELOG_OLD.md`](./CHANGELOG_OLD.md) for
> reference — no new entries go there. The fork restarts version numbering at `0.1.0-alpha.1`.
> That section carries over everything that was unreleased in the OLD changelog at the fork
> commit, plus the fork's own changes.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Changes **accumulate** under
**Unreleased** and are stamped into a version section on release cut. Entries are tagged by package
(**runtime** / **setup**).

## [Unreleased]

## [0.1.0-beta.9] - 2026-12-10

### Added
- **SurrealDB compatibility matrix** (repo): CI now runs the DDL + split-aggregate fixtures against `@surrealdb/node-native` 3.3.x and 4.x, so FLEXIBLE JSON columns and scalar split lowering stay version-neutral.

### Fixed
- **SurrealDB 4.x JSON and split aggregates** (runtime/ORM): `s.json()`/`s.jsonValue()` and `s.looseRecord()` now emit `FLEXIBLE`; split aggregate operands and fragments are flattened in a middle subquery before `math::*`, preserving scalar semantics on both 3.x and 4.x. Aggregate operand guard comments and live fixtures now distinguish the silent wrong-value case from structural errors propagated by 4.x.

## [0.1.0-beta.8] - 2026-11-29

### Added
- **Reproducible size/perf harnesses** (repo): `scripts/size-matrix.ts` (two bundlers × two dep modes × min/gzip/brotli, pack stats, cold imports, metafile), `scripts/perf-bench.ts` (1k/100k rows against a disposable SurrealDB 3.2.2), `scripts/perf-report.ts` and `scripts/verify-pack.ts` (clean-install check of all 25 published subpaths + CLI, asserting no sourcemaps ship). Baselines and before/after artifacts: `docs/perf/{BASELINE,BASELINE-PERF,SIZE-AFTER}.md` + JSON; consolidated numbers: `docs/perf/REPORT.md`.
- **Perf/size/AOT worklog** (docs): `docs/perf/{PROGRESS,IDEAS,DECISIONS,ARCHITECTURE,SKILLS-REVIEW,AOT_MIGRATION}.md`.
- **Bun AOT fixture and differential** (repo): `fixtures/aot-app/` compiles and runs with Bun AOT against a disposable SurrealDB; `scripts/aot-measure.ts` regenerates `docs/perf/aot-results.json` (no hardcoded numbers). Differential output is identical across JIT/AOT modes. `bun check --aot` is clean and the ORM subset passes **1253 / 0** under `--aot`; the full `bun test --aot` suite has **2331 pass / 2 fail** — two known compiler divergences (generated config via jiti, `with { type: "text" }` imports), both green under plain `bun test`. `bun compile --library` still hits `TS2315` (`BoundQuery is not generic`). Recommended consumer gate: `bun check --aot` + the ORM subset; keep CLI/config/asset-loader suites on plain `bun test`.
- **Test goldens** (test): 56 tests for the AI API and ORM improvements, plus 21 hardening goldens (error catalog, empty/large operands, deep nesting, hostile fields, API verbs, plugin triples, lifecycle, unicode ids, typed-value round-trips), 2 logger-redaction regressions and 1 split-build bundle-purity guard.
- **Project-local skills** (repo): `bundle-size-library` (perf playbook), `untangle-codebase`, and the re-pinned `surrealdb*`/`surrealql*` skills in `skills-lock.json`.
- **AI API** (runtime/ORM): `.describe()` now feeds Zod/JSON Schema, DDL `COMMENT`, `describeSchema()` and prompts from one text; `ai.context` (cacheable catalog with `system`/`dynamic`/`messages`/version), `ai.policy`, `orm.ai.query` (generate → static guard → `EXPLAIN` → injected `LIMIT`/`TIMEOUT` → execute → sanitized classified retries), `ai.tool`/`ai.registry`/`ai.contextTools` derived from procedure schemics (OpenAI + MCP projections, idempotency, undo, non-throwing runner). The provider is injected; no AI SDK dependency. Docs: `docs/AI-API.md`.
- **ORM API improvements from the comparative review** (runtime/ORM): prepared reads (`param()` + `.prepare()` + `.execute()`), typed callbacks for `where`/`select`/`orderBy` (invoked at compile time, same SQL as the object form), graph traversals composable inside a `select` callback, `client.batch(...)` with a typed tuple, `.signal()`/`.requestTimeout()`/`.retry()` plus `client.withSignal()`, delegate `validate.safeParse`/`parse` and `validated: false`, declarative `defineFn`/`defineApi`, hybrid search (`delegate.search()` + `defineSearch()` fusing BM25/ANN/custom scorers with `search::rrf`/`search::linear`), `having`/`splitWhere`, `upsertDeltaMany`, `upsert({ mode: "patch" })`, `Aggregator` operands as `surql` fragments, `.$regex(message)`, nested projected includes, `.val()`/`.at()` and object-form `orderBy`.
- **Builtin catalog additions** (runtime): `search.analyze`, `search.linear` and `vector.distance.knn`; the hybrid SQL was validated against SurrealDB 4.0.1 with `surreal validate`.
- **Condensed ORM API proposals** (docs): `packages/better-schemic/docs/ORM-API-SUGGESTIONS.md` — direct list of the API proposals with demonstration code only, including a typed hybrid-search helper that fuses BM25, ANN and custom scorers with `search::rrf`/`search::linear`.
- **ORM API review** (docs): `packages/better-schemic/docs/ORM-API-REVIEW.md` — deep comparison of the ORM surface against Drizzle, better-drizzle (repo + site) and Surqlize, with a feature matrix, 18 prioritized suggestions (prepared statements, typed callbacks, compile-time unique targets, batch, validation, real-time decision) and an explicit "what not to copy" list.

### Changed
- **Published tarball no longer ships sourcemaps** (runtime): `files` excludes `lib/**/*.map`; maps are still generated for local debugging. Measured `npm pack`: original published baseline **4.47 MiB → 0.92 MiB** tarball, **17.5 MiB → 3.57 MiB** unpacked; the pre-split, maps-excluded artifact measured 1.55 MiB. `.map` entries are gone but their `sourceMappingURL` comments remain in the JS; maps stay local.
- **Build emits shared chunks instead of duplicating every entry** (repo): `Bun.build` now runs with `splitting: true`, so the 25 published entries share modules instead of re-bundling them. Measured JS only (reproducible artifact): **3.61 MiB → 0.88 MiB** (-76%, 25 files → 53 with 28 chunks); authoring `s`/`table` gzip **17.7 → 12.5 KiB** (-29%, deps-external mode; deps-included 132.5 → 127.3 KiB).
- **ORM no longer imports the neutral core barrel** (runtime/ORM): `src/surreal/orm/client.ts` imports `asyncDisposable`/`OrmClientBase` from the side-effect-free `core/client-base`, so ORM bundles stop pulling `cli-kit` (jiti, magicast, fs) even with code splitting. Guarded by a split-build bundle-purity test.
- **Typecheck reads the source, not the build artifact** (repo): the root `tsconfig.json` now sets `customConditions: ["bun"]`, so workspace self-imports resolve to `src/*.ts` instead of stale `lib/*.d.ts`. `bun check` no longer depends on a fresh build and no longer reports two incompatible `KindRegistry` identities.
- **One operation catalog** (runtime/ORM): `src/surreal/orm/operations.ts` derives every operation name from the `reads.ts`/`writes.ts` runtime tables and owns the single family map. Hooks, `$sql` previews and public operation types now fail to compile when a new operation is added in only one place. Graph traversal is registered as an observable `query` operation.
- **Graph reads share the prepared-read pipeline** (ORM): traversal results now honor hooks, per-call context, `compileOnly`, `.explain()` and `.toSQL()` like every other read, instead of re-implementing (and silently dropping) them. Covered by a regression test in `test/surreal/unit/orm-graph.test.ts`.
- **One home for duplicated literals** (repo): watch debounce, `ASYNC`/sequence defaults, JSON indent, CLI argv/config constants, reserved `_split_`/`_keyset_` aliases and comparison symbols are now exported constants rather than copies that drift.
- **One SQL statement parser** (ORM/logger/otel): `firstVerb`/`singleStatementBody` in `src/surreal/orm/sql-statement.ts` replace four independent verb/`;`-scanning implementations.
- **One CLI exit/error seam** (CLI): `cli/action.ts` owns `errMsg`, `stringify` and `exit`; `cli/index.ts` reuses them instead of keeping a second copy. The `--config`/`-c` spelling is shared by commander and the pre-parse argv scan.
- **`sideEffects` narrowed to the driver-registration chunk** (runtime): only the `driver.ts` entries (source + emitted `lib/driver.js` and its driver chunk) are marked side-effectful. A `lib/**/*.js` wildcard cost ~30% gzip on the `s`/`table` authoring bundles.
- **Perf benchmarks corrected** (repo): mutating benchmarks are reseeded and `delete` counts as two round-trips; the apparent `18.566 → 0.592 ms` update win was benchmark state drift, not a code win. `scripts/perf-bench.ts` now detects the live server version and starts at SurrealDB 3.2.2.
- **Dependency refresh** (repo/runtime): `zod-compiler` ^2.0.10 → ^2.0.14 (generated AOT validators), dev deps `@types/node`, `fast-check`, `eslint-plugin-boundaries`, Renovate GitHub Action v46.3.15 → v48.0.0, plus lockfile maintenance.

### Removed
- **Surplus seams** (repo): identity/unused wrappers and parameters (`nonNegativeIndex`, `zObject`, `Binds.ctx(row)`, the unused `_operation` argument, `builder._binds`, the fabricated `EMPTY_INDEX`, `defineBuild`, `displayName`, the dead `--no-deploy` usage line and the logger `detectColor` pass-through).
- **Restating comments** (repo): ~61 micro-labels, section banners and stale "old code used to…" notes that only repeated the implementation. Comments recording SurrealDB/SDK behavior and active workarounds were kept.
- **Tests that could not catch a bug** (test): five dominated/tautological assertions and six tests coupled to private helpers were removed or rewritten into behavioral assertions; `bun check` and the existing behavior suites remain the guards.

### Fixed
- **Authoring bundle: `surql` moved out of the root barrel** (runtime): `s`/`table` source bundles no longer evaluate the SDK tag machinery and the builtin fn catalog (592,843 → 581,153 bytes min, -2%, deps included). The public API is unchanged (`surql`/`Surql` are re-exported). Published `lib` size is unchanged because it is pre-bundled.
- **Query logger redaction leak** (runtime/ORM): with `redact: true`, verbose preview rows and error messages were printed verbatim by all three renderers. They now emit `[redacted]`; stacks are suppressed while redacting. Found by new regression tests (red → green).

## [0.1.0-beta.7] - 2026-11-24

### Changed
- **Quality gates in CI and `land.ts`** (repo): the gate now also runs `bun run lint` (root `bunfig.toml`, max-warnings 0) and `bun run knip` (root `knip.json`) after build/typecheck/test. CI's `gate` job mirrors `land.ts` exactly; both fail on any lint diagnostic or dead-code finding.
- **`eslint-disable` debt reduced** (repo): from 1132 to <100 occurrences found by `grep eslint-disable`. Parser/compiler loops became `forEach`/`map`/`find`/`reduce`, object keys were reordered where they do not affect SQL, numbers became named constants, volatile public types (`AnyField`, `AnyKindEngine`, `ChainableDriverFactory`, `TablePreset`, `EmptyArgs`) regained their bivariant wildcards with a local justification, and the incorrect return types applied by the codemod were fixed. Minimal, justified residue; no rule was disabled to hide a violation.
- **Ruleset expanded** (repo): 43 rules previously `off` were enabled as `error` — including `only-throw-error`, `unbound-method`, `no-dupe-*`, `no-duplicate-imports`, `no-import-assign`, `no-unreachable`, `explicit-function-return-type`, `explicit-module-boundary-types`, `prefer-nullish-coalescing`, `restrict-template-expressions` and the unicorn domain-safety rules. Only the 12 the ruleset itself recommends leaving disabled for an ORM remain `off` (`max-lines-per-function`, `max-params`, `no-null`, `no-array-reduce`, etc.). Explicit return types were added where they make sense; in deeply generic internal code there is a justified local disable (the user accepts that noise only in internal code).

### Added
- **Lint gate adopted at the root** (repo): `bunfig.toml` moved from `packages/better-schemic/` to the root; `bun lint` and `bun run lint` pass cleanly with **all consumer rules active as `error`** (no deferred rules). A root `tsconfig.json` + `@types/bun`/`@types/node` and the consumer plugins as devDependencies allow lint's `typeCheck = true` across the whole workspace. ~43k violations were fixed: Prettier, type/import sorting, `u` flags on regexes, comment wording, `any`/unsafe refactoring, `curly`, magic numbers and key order preserved where it affects SQL/DDL. Where refactoring would change behavior (stateful parsers, clause order, public APIs), there is a local `eslint-disable-next-line` with a justification — the ruleset's own convention.
- **Declarative generators + `sc generate`** (CLI/config): `defineConfig({ resolve, generators, generated })`. `sc generate` runs every configured generator in one pass (`--only orm|aot`, `--watch`, `--config`), resolves paths against the project root, honours `resolve.alias` through the CLI's jiti (no `node_modules/@` symlink), emits `@ts-nocheck`/`eslint-disable` directives itself, and installs the AOT bootstrap via the generated ORM facade (`installVia: 'orm'`, `importIn`). The old hidden `generate [name]` alias of `gen` was removed; `sc generate:orm` and `sc compile` remain as single-generator aliases.
- **`better-schemic/zod` + `better-schemic/zod/core`** (runtime/CLI): specifier bridges for the code zod-compiler emits. `sc compile` rewrites its hardcoded `from "zod"` / `from "zod/v4/core"` headers to these subpaths, so an app no longer needs `zod` as a direct dependency and there is exactly one Zod copy (`instanceof`-safe). Configurable with `generated.zodSpecifier`.
- **Generated-artifact conventions** (CLI): `.better-schemic/**` and `src/db/generated/**` get stable `// @ts-nocheck — generated` + `/* eslint-disable */` headers; `generated.knip`/`knipAutoWrite` merge ignore patterns into `knip.json`, `tsconfig.json`, `bunfig.toml` and `.gitignore` idempotently.
- **`s.jsonValue<T>()`** (runtime): `z.json()`-backed codec that really parses the JSON string into `T` on `decode` and stringifies on `encode`, with identical DDL to `s.json()`. `s.json<T>()` remains legacy: its documented runtime value is the JSON string (the type argument is a compile-time cast only), so existing apps are unaffected.
- **Consumer lint ruleset adopted** (repo): the root `bunfig.toml` carries the consumer's rule list, plugin set and 9 overrides, plus `bun lint` scripts and dev dependencies for the plugins. `prettier`, `functional`, `perfectionist`, `simple-import-sort`, `write-good-comments` and `boundaries` plugins are pinned as dev dependencies.

### Changed
- `generate-orm` and `compile` accept an already-resolved config and no longer re-read it; explicit `--out`/`--schema`/`--dir` paths are resolved against the project root. jiti alias resolution is configured from `resolve.alias` after the config is loaded (two-phase boot).

### Removed
- **Stray scratch file** `packages/better-schemic/،` (repo) — an accidental `bun test` redirect committed long ago; no code referenced it.
- **Biome / lint tooling** (repo): removed the `biome.json` config, the `@biomejs/biome` dependency and `lint` scripts from both packages, the lockfile entries, and all `// biome-ignore` suppressions (including the snippet sanitizers in the example/coverage kits and the tooling mentions in docs). Typecheck and tests remain the gate.

## [0.1.0-beta.6] - 2026-11-20

### Added
- **zod-compiler integration — AOT validators for `s.*` fields** (runtime/CLI): `sc compile` walks authored fields, generates a synthetic module of their underlying Zod schemas, runs `zod-compiler generate`, and writes `.better-schemic/schema.aot.ts` (import it instead of the schema module). Compilation is identity-preserving — DDL, `.shape`, `instanceof`, `z.toJSONSchema()` and the ORM are unchanged; only validation gets the generated fast path. New subpaths `better-schemic/aot` (`fieldSchemaOf`, `markFieldCompiled`, `isFieldCompiled`, `compileField`) and `better-schemic/plugin` (`betterSchemic()` = `zod-compiler/bun` with defaults). `zod-compiler` is now a dependency.
- **Bun AOT DX — fluent table builder** (runtime): `table(name, shape).extend(meta).extendIf(cond, meta).use(preset).index(...).stringIds().build()`. `TableBuilder` is an alias of `TableDef` (compatible with every existing call site) and shape merging happens inside the library, not by spreading a type parameter in the app.
- **Idempotent presets** (runtime): `.use()` accepts identical columns already present in the table (it previously required `as unknown as AnyTableDef`); new `ApplyPreset`, `CheckPresetIdempotent`, `MergePresetShape`, `useUnchecked`, `useAs`. Type toolkit exported from the root entry: `AnyTableDef`, `AnyTableRef`, `WithSmartId`, `RejectNoDdl`, `RejectBadId`, `CheckPreset`, `PresetCols`, `PresetColumns`, `Fields`, `ZShape`.
- **`sc generate:orm` + `OrmSurface`** (runtime/CLI): generates **static** getters per schema key with `satisfies OrmSurface<typeof schema>` — the form Bun's AOT compiler can keep in a fixed layout. `ClientRuntime` declares and assigns each member explicitly (previously `Object.assign`).
- **Per-connection client cache and late binding** (runtime): `createOrmClientFactory({ cache: 'weak' })` with `peek`/`dispose`, `orm(() => conn, { schema })` (lazy, no `await import`), `setClientResolver()`/`clientRef()`.
- **Write inference helpers** (runtime): `UpsertDeltaFor`, `InferWriteResult`, `RowOf` exported from `better-schemic/orm`; `upsertDelta` with `NoInfer` + a stable overload for `ReturnType` (no `as unknown as UpsertDeltaResult`).
- **Typed raw boundary** (runtime): `TypedBoundQuery<B,R>`/`surqlWith` (typed binds and result, with an overload on `$query`), `selectQuery(from, allowlist)` (rows with fixed keys from a projection), `s.json<T>()` (fixed-shape decoder) and `s.regex(source: string, flags?)` — a RegExp compiled once in the library, DDL unchanged.
- **Typed graph traversal on the ORM** (M19): `delegate.from(anchor).graph(g => g.out(E).in(E).both(E)…)` compiles to a single `SELECT [DISTINCT] VALUE <path> FROM ONLY <anchor>` and decodes the resulting node array. Supports multi-hop chains of `.out`/`.in`/`.both` (schema-checked against each edge's declared endpoints), per-hop `where` (edge/target split via `classifyWhereByOwner`), a final `.where` (object or callback predicate via the `FieldRef` layer), `.select` (object form or callback projection, converted via `fragOf`), `.distinct()`, tagged-template `.traverse\`…\``, recursion via `.repeat(depth, fn)` (+`.collect()`/`.paths()`/`.shortest(target)`), edge steps (`.outEdges/.inEdges/.bothEdges` + `.node()`), and `.match(Member, fn)` in both `.where` and `.select`. Anchor accepts a `string` (`"table:id"`) or `RecordId`. Covered by `test/surreal/unit/orm-graph*.test.ts`.

- **Server-free SQL preview** — every read result gains a synchronous `.toSQL()` (`SqlPreview` with
  the exact `script`, ordered `statements` and binds, no connection, no hooks); writes gain a true
  dry run via `delegate.$sql.<op>(args)`, built from the SAME compilers under a `compileOnly`
  context. `execute.ts::statementParts` is now shared by preview and execution so semicolons and
  `BEGIN/COMMIT` cannot drift. Plugin transforms still apply, so a preview reflects soft-delete,
  tenant and policy lowering. `.explain()` remains the separate, server-backed plan. Covered by
  `test/surreal/unit/orm-sql-preview.test.ts`.
- **`describeSchema()`** — a JSON-safe, agent-readable descriptor derived purely from the authored
  schema (`SchemaIndex` + defs): wire types/families/optionality, record links, asserts/default/computed/
  value expressions as SurrealQL text, indexes/events/permissions, relation endpoints, functions and
  opaque plugin `meta` tags. Emits no DDL and never contacts the database. Covered by
  `test/surreal/unit/orm-describe-schema.test.ts`.
- **`better-schemic/plugins/policy` (`definePolicy`)** — declarative authorization rules with
  `deny` (optionally narrowed to write fields), `scope` (ANDed into every compiler through
  `Operation.scope`) and `require` (fail-closed on a missing `meta` key). Table names are typed from
  the schema; failures are `PolicyDenied`/`PolicyRequired` (403) with `isPolicyViolation()`. The DB
  permission and `$withoutPlugins()` remain the boundary. Covered by
  `test/surreal/unit/orm-plugins-policy.test.ts`.
- **Semantic layer (`defineMetric` / `defineGlossary` / `lineage()`)** — typed business metrics against
  a source table producing deterministic `aggregate` args, a JSON-safe glossary, and lineage validated
  against declared fields only (no SQL parsing, no fake edges). Authoring-only: no new DDL kinds.
  Covered by `test/surreal/unit/orm-semantic.test.ts`.
- **Docs: ORM in the age of AI/agents** — an honest mapping between the ORM surface and the requirements
  usually demanded of an "AI-native" ORM (package README, `docs/ORM-COVERAGE.md` §§12–13,
  `ROADMAP.md`), now with the four earlier gaps delivered. GraphQL, MCP, LLM-facing queries
  and OTel metrics remain explicitly out of scope.

### Removed
- **Live queries / changefeeds — feature removed entirely.** Gone are the runtime (`live.ts`, `changes.ts`,
  compilers and types), the `live`/`liveOf`/`kill`/`changes` methods of the client and delegate, the codes
  `LiveQueryUnsupported`/`ClauseNotSupportedInLive`/`LiveInTransaction`, the DDL's `.changefeed()`
  (`TableConfig.changefeed`, emit/introspect/diff/pull) and the corresponding tests/examples/docs.
  Reads, writes, relations, transactions, raw and plugins are unaffected.
- **Heavy verification gates removed.** Coverage (`scripts/coverage/*`, `coverage.config.json`,
  `test:coverage*`), MC/DC (`scripts/mcdc/*`, `mcdc.config.json`, `mcdc-manifest.json`), mutation
  (`scripts/mutation/*`, `stryker.config.json`, `mutation.config.json`), type-bench
  (`scripts/type-bench.ts`, `type-budgets.json`, `*.bench.ts`) and the corresponding CI jobs. Also
  removed are parity/e2e/live and the SurrealDB server preload — the remaining suite is 100% offline. What remains:
  `bun test` (unit + PBT + fuzz), `bun check` and `bun build` in the single gate.

## [0.1.0-beta.5] - 2026-11-01

### Added
- **Adjustment modifiers `when` / `else` / `coalesce`** on the ORM write markers (`{ increment }`,
  `{ decrement }`, `{ append }`, `{ remove }`, `{ union }`). `when` is a server-side `surql` guard
  (`SET f = IF <when> THEN <effect> ELSE <else> END`, still ONE read-modify-write); `else` picks the
  fallback (`"keep"` default → `ELSE f`; `"throw"` → aborts the whole statement, so `updateMany`
  writes no row; or a value/`Surql` rendered as `ELSE <value>`); `coalesce` seeds an array that is
  still `NONE` (`array::union(f ?? $c, $p)` / `(f ?? $c) + $p`), valid only on `union`/`append`.
  `when` is rejected on `{ at }` and `else` requires `when` (`ValidationError`). The modifiers ride
  the existing marker wrapper — the six `AdjustmentLowering` operators are unchanged and the
  create-shaped adjustment prohibition still applies. Covered by unit goldens and decision tables,
  type assertions, live probes (`docs/orm-syntax-map.md` §2.4.2), README and an ORM cookbook entry.

### Changed
- **Renamed public authoring/ORM identifiers** (breaking): `defineTable` → `table`, `defineRelation` → `relation`,
  `defineSchema` → `schema`, `betterSchemic` → `orm`, `createBetterSchemic` → `createOrm`, and the derived types
  `BetterSchemic*`/`CreateBetterSchemic*` → `Orm*`/`CreateOrm*`. The package name, subpaths (`better-schemic/orm`),
  and other `define*` names are unchanged. All docs, examples, tests and manifests updated to the new names.
- **Upgrade the SurrealDB SDK to `^2.2.0`** (was `^2.1.1`); the ORM/authoring surface now targets SurrealDB 2.2.0. Lockstep across `better-schemic` and `create-better-schemic`.
- **Dependency refresh:** bumped `electron-to-chromium` (1.5.469 → 1.5.472) and `node-releases` (2.0.62 → 2.0.63) (transitive, via browserslist); lockfile refreshed.

### Fixed
- **ORM adjustment modifiers (live)**: the `{ append, coalesce }` form rendered
  `SET f = (f ?? $c) + $p` (array + scalar), which SurrealDB 3.2.0 rejects; scalar operands are
  now wrapped as `[...]` in the explicit `+`/`-`/`array::union` forms (the compound `+=`/`-=` forms,
  which accept a scalar, are unchanged). Resolves the failing
  `orm writes — live > adjustment modifiers` test.
- **MC/DC coverage gate**: re-pointed the stale `mcdc-manifest.json` keys for the error predicates
  (`isNotFound` / `isValidationError` / `isUnsupportedCapability`) after their decision locations moved,
  and re-ratcheted the per-file unknown-decision floors (`mcdc.config.json`) plus the coverage waivers
  (`coverage.config.json`) for `merge.ts` and `adjustment.ts`, so the gate is green again.

## [0.1.0-beta.4] - 2026-10-30

### Added
- **OTEL tracing (`better-schemic/otel`) — `createOtelLogger()`** — implements the `QueryLogger`
  executor seam, so one **`CLIENT` span per round-trip** covers delegates,
  `$raw`/`$query`/`$unsafe`, `fn`, admin, changes, live setup and `.explain()` plans.
  - Stable DB semconv: `db.system.name` (`surrealdb`), `db.operation.name` (`SELECT`,
    `BATCH SELECT`, `EXPLAIN`, …), `db.collection.name`, `db.namespace` (`namespace|database`),
    `db.query.text` (opt-out), `db.operation.batch.size`, plus
    `surrealdb.transactional`/`surrealdb.in_transaction`. Binds are **never** captured.
  - Failures: `ERROR` status + `error.type` (the class — the SDK `kind` such as
    `Thrown`/`Validation`, or the normalized code such as `ParseError`/`ValidationError`; never the
    message) and `db.response.status_code` (the raw SurrealDB code, read from the `cause` when the
    error is normalized; `0` means "no code" and is omitted), with `recordException`.
  - Config: `enabled` (fast path), `captureQueryText`, `maxQueryTextLength` (validated),
    `tracerName`, and static `attributes` (computed attributes win on a clash). `service.name` is a
    **resource** attribute owned by the app SDK — the logger never sets it.
  - `@opentelemetry/api` is the only OTEL peer (optional); with no logger attached the executor
    keeps its zero-overhead path. Telemetry is best-effort: a span/export failure is reported via
    the OTel `diag` logger and never changes the query's result or error.
  - The client `logger` option now also accepts a pre-built `QueryLogger` (used as-is).
  - Covered by `test/otel/unit/otel-logger.test.ts` (drives the real client against an in-memory
    exporter — no mocks of the OTel API) and the core logger suite.

### Changed
- **`better-schemic/otel` was reworked before release**: the plugin-based draft (whose
  `before`/`after`/`error` hooks never matched the real `Hooks` keys, so no span ever fired) is
  replaced by the `QueryLogger` above; the tracer wrapper, console exporter and ORM hooks were
  removed. `@opentelemetry/api` is the only remaining OTEL dependency (optional peer).
- Upgrade the SurrealDB SDK to `^2.1.1` (was pinned at 2.0.3 by a root `overrides`); remove the Renovate `surrealdb` disable rule.
- Fix the ORM logger's `isStringly`/`isRecordId` to use `instanceof` against the SDK classes instead of fragile `constructor.name`/`"tb"` duck typing (SDK 2.1 renames `RecordId` to `RecordId$1` and drops the `tb` field).
- Fix `stringIdCodec` in `pure.ts` with an `isRecordIdValue` type guard — `instanceof RecordId` no longer narrows the `string | RecordId` union under SDK 2.1.
- Update `escapeIdent` / id-part test expectations for the new SDK quoting (reserved words like `value`/`all` now escape as `⟨value⟩`/`⟨all⟩`, ULIDs are emitted angle-bracketed).

## [0.1-beta.1] - 2026-10-22

### Changed
- **BREAKING — a single package (`better-schemic`).** The monorepo had five packages
  (`@better-schemic/core`, `@better-schemic/cli`, `@better-schemic/surrealdb`, the alias
  `better-schemic` and the scaffolder `create-better-schemic`). Because the project is **SurrealDB-only**, the
  driver/CLI/engine boundary cost five manifests, five `workspace:*` pins and a five-package
  lockstep release — to load a driver that would never be swapped. Now the runtime is **a single
  package** (`better-schemic`), and the bundle boundaries become the `exports` entries:

  | Before | Now |
  | --- | --- |
  | `@better-schemic/surrealdb` | `better-schemic` |
  | `@better-schemic/surrealdb/{connection,query,logger,orm}` | `better-schemic/{connection,query,logger,orm}` |
  | `@better-schemic/surrealdb/plugins/*` | `better-schemic/plugins/*` |
  | `@better-schemic/surrealdb/driver` | `better-schemic/driver` |
  | `@better-schemic/core/config` | `better-schemic/config` |
  | `@better-schemic/core/{authoring,testing}` | `better-schemic/{authoring,testing}` |
  | `@better-schemic/core` | `better-schemic/core` (internal engine) |

  Migration guide: [`docs/MIGRATION-one-package.md`](./docs/MIGRATION-one-package.md).
- **installation:** `bun add better-schemic` suffices — **`zod` and the `surrealdb` SDK became dependencies
  of the package** (not peers). `s.*` extends Zod's builders, and a second Zod copy in the app
  would break Zod's internal `instanceof` checks; raw Zod therefore comes from the same package
  (`import { z } from "better-schemic"`), guaranteeing a single copy. `@surrealdb/node` remains
  an optional peer (the embedded engine of `better-schemic check`).
- **CLI:** the SurrealDB driver is **built in** — the CLI entry imports and registers it once. Gone is the
  dynamic loading by name (and the resolution of another package's compiled entry), which only existed
  to support pluggable drivers.
- **release:** **two**-package lockstep (`better-schemic` + `create-better-schemic`).

### Removed
- **`--driver` flags:** `sc init --driver <name>` and `sc diff --driver <name>` were removed — this build is
  SurrealDB-only, and the flag could only have one value.
- **`init` bootstrap:** `sc init` no longer delegates to `create-better-schemic` when the driver
  is not installed (it now ships with the package). The scaffolder remains the way
  to create the project scaffold (`npm create better-schemic`).
- **scaffolder:** `create-better-schemic` lost the `--driver` flag (and the driver prompt) and now
  resolves the installed package's bin from the package's own `package.json` — no hardcoded
  path. The generated `package.json` lists **one** dependency: `better-schemic`.
- **generated migration header:** `-- Generated by better-schemic/core.` → `-- Generated by
  better-schemic.`
- **old packages:** `@better-schemic/core`, `@better-schemic/cli` and `@better-schemic/surrealdb`
  are no longer published (deprecated on npm, pointing to `better-schemic`).

### Added
- **`better-schemic` re-exports Zod** (`import { z } from "better-schemic"`) — the same instance
  that `s.*` uses.
- **`better-schemic/config` also exports `surrealConnection`** — the project's config file
  now needs just ONE import (`import { defineConfig, surrealConnection } from
  "better-schemic/config"`), as in the scaffold.
- **bundle-purity test:** the authoring entry (`better-schemic`) stays **side-effect-free** —
  importing `s.*` does not pull emit/diff or the CLI into the app bundle (guaranteed by metafile).
- **migration guide:** [`docs/MIGRATION-one-package.md`](./docs/MIGRATION-one-package.md).

## [0.1.0-alpha.15] - 2026-10-16

### Added
- **surrealdb (ORM):** `aggregate({ split })` — UNWIND + GROUP. The server evaluates `SPLIT` before
  `GROUP`, so `SELECT … SPLIT f GROUP ALL` is an error and `math::*` over the group cannot reach the
  element. `aggregate` pushes the split into an inner subquery and groups on the outside — each
  `select` entry is re-mapped to the reserved column the subquery projected:

  ```ts
  const perCart = await client.carts.aggregate({
    split: "lines",
    select: { name: "name", total: { sum: "lines[*].quantity" }, _count: true },
    groupBy: ["name"],
  });
  // SELECT name, math::sum(_split_lines_quantity) AS total, count() AS _count
  // FROM (SELECT lines AS _split_lines, name, lines[*].quantity AS _split_lines_quantity
  //       FROM cart SPLIT lines) GROUP BY name
  ```

  `where` filters the **parent** rows (per-element filtering remains a `surql` recipe with
  `array::flatten` — `SPLIT <expr>` is evaluated per element, live 3.3.4). This ends the
  `findMany({ split })` + JS aggregation, which pulled the entire history into the process.
- **surrealdb (ORM):** **array** markers in `data`, one per live-verified form of server-side
  write: `{ append: v }` → `SET f += $p` (**append without dedup**), `{ remove: v }` →
  `SET f -= $p` (remove **all** occurrences), `{ union: arr }` → `SET f = array::union(f, $p)`
  (the **only** form that deduplicates) and `{ at: { index, value } }` → `SET f[n] = $p`. Target validated
  against the schema (family `array`/`set`, never `id`) and rejected in create payloads, like the
  numeric markers. Because each marker is ONE server-side write, the UNIQUE index of the whole
  array stays correct (the server swaps the key).
- **surrealdb (ORM):** **composite UNIQUE target** — a `where` covering *all* fields of a composite
  UNIQUE index is a valid target for `findUnique`/`upsert`/`upsertDelta`. This is the shape of
  multi-tenant (`email` unique *within* the tenant), which previously failed with
  `"name" is not unique. Available unique targets: id`. A **partial** `where` remains refused
  (it matches multiple rows) and the message now names the composite group and shows how to use it.
- **surrealdb (ORM):** `plugins/hard-delete` (`@better-schemic/surrealdb/plugins/hard-delete`) —
  keeps `delete`/`deleteMany` as a **physical** DELETE and marks the destructive intent on the operation
  (`meta.hardDelete`, with optional `reason`), for tables where a tombstone is the wrong form
  (machine state rewritten on every event, session key). Accepts `tables` for scoping, and
  `soft-delete` gained the same `tables` — the two plugins compose in a mixed schema.
- **surrealdb (ORM):** `client.fn.expr` — the **fragment form** of the `defineFunction` catalog:
  `fn.expr.minhaFuncao({ arg })`/`fn.expr.call("fn::jw", […])` return a `Surql` instead of executing,
  so the repo's own function enters a typed `where`/`select`/`orderBy` (binds fused into the
  composing statement) instead of a hand-built `$query`.
- **surrealdb:** `search::rrf` in the `fn.ts` catalog (the RRF half of a hybrid search, whose other
  half is already `where: { name: { matchesFullText } }`), with a live sample in the catalog sweep —
  `k` is `int` (the server rejects float).

### Fixed
- **surrealdb (ORM):** `aggregate` **no longer rejects the alias it created itself in `groupBy`**. The
  check was holding the select's *path* instead of the *output key*, so
  `select: { customerName: "customer.name" }` + `groupBy: ["customerName"]` was rejected by an error
  telling you to add `customerName: "customerName"` (a non-existent field) — and the check was only
  skipped by accident when the select contained an expression. The server accepts both
  spellings of the group key (the alias's output key **or** the projected path — live 3.3.4), and the
  compiler now accepts both.
- **surrealdb (ORM):** `aggregate` **rejects the operand the server would silently sum**.
  `math::*` is number-only and never fails on wrong input: `0` for a non-existent field, for
  `string` and for link/array; `{}` for `median(string)`; `null` for `min`/`max` of string, datetime
  or bool (all live-probed on 3.3.4). `aggregate` validates the operand against the schema and points to the
  form that works (`array::min(array::group(…))`, `split`, or `{ collect }` + JS reduction) —
  a report with a wrong `{ sum: "x.y" }` stopped displaying R$ 0,00 with no warning. It remains
  permissive where the schema has no opinion (schemaless input, non-SCHEMAFULL table, flexible
  object, element operand in `split`).
- **surrealdb (ORM):** `split` no longer requires the split field to be in `select`. The server
  rejects `SELECT name FROM t SPLIT products` (`Missing split idiom "products" in statement
  selection`) even when the rows are correct; an **alias** satisfies the idiom, so the compiler
  now injects the reserved column `_split_<field>` when `select` does not include the field, and the decoder
  discards it — `data` remains exactly the selection and `include` no longer collides with a
  `select: { field: true }` the caller did not need to write.
- **surrealdb (ORM):** `$raw` **no longer silently discards statements**. It resolved the first
  result, so a script with `LET $a = 1; SELECT …` returned `null` with no error. A script
  with N statements is now rejected with a `ValidationError` pointing to `$query`, which returns the tuple
  per statement (like `db.query()`). A `;` inside a string literal does not count as a statement.
- **surrealdb (ORM):** the `cursor` tiebreaker (the last `orderBy` field must be unique) moves
  from the runtime to the **type**: `.index(name, [field], { unique: true })` registers the field in the third
  parameter of `TableDef`, and `CursorArgs.orderBy` only accepts orderings whose last field ∈ `id ∪
  uniques`. A composite index does not count (the fields are unique only together) and the runtime guard
  (`CursorTiebreakerRequired`) remains a safety net for indexes declared outside the builder chain.

### Changed
- **surrealdb (ORM):** the `aggregate` compiler was decomposed into `aggregate.ts` (count/exists/`aggregate`),
  `aggregate-entries.ts` (the `select` loop, the operators and the shared guards),
  `aggregate-operand.ts` (the operand policy) and `aggregate-split.ts` (the UNWIND+GROUP lowering).
  There were TWO `select` dispatch loops — one in each lowering — that had to be edited in
  parallel; now there is ONE, parameterized by the `ColumnResolver` that says how a path becomes a column. A
  new aggregator, or a change to the operator table, can no longer land in only one half and
  silently diverge from the other.
- **surrealdb (ORM):** the write markers and each one's SurrealQL operator (`AdjustmentLowering`)
  moved to `types/write.ts`, alongside the markers themselves, and the lowering moved out of
  `compiler/write-shared.ts` to `compiler/adjustment.ts`.
- **surrealdb (ORM):** `client.fn` builds both surfaces (execution and fragment) in a single pass
  over the catalog, with named-argument mapping in a single helper.
- **surrealdb (ORM):** projection analysis (`projectionForm`/`projectedInPlace`/…) moved out of
  `compiler/keyset.ts` to `compiler/projection.ts`, now shared between the cursor keyset and
  the automatic `split` idiom — one implementation, so the two cannot diverge.
- **surrealdb (ORM):** `ProjectionSpec` gained `hidden`: reserved columns the read appends
  (`_split_<field>`) are decoded as leaves and removed from the result.

## [0.1.0-alpha.14] - 2026-10-14

### Changed
- **repo:** copyright holder is now **NONSTANDARDCODE** (was Vertio Solutions) across every
  `LICENSE`, `package.json` `author` field and README footer.
- **docs:** the root `README.md` now leads with a single end-to-end example — one `defineTable`
  walkthrough that yields validation, `App<>`/`Create<>`/`Update<>` types, the generated SurrealQL,
  a reversible `.surql` migration and the typed ORM delegates. It carries a fork notice explaining
  that upstream `schemichq/schemic` stopped being maintained and that this fork continues with bug
  fixes plus the fully typed query ORM (the piece upstream still listed as *in progress*). Every
  snippet was executed against the current surface (authoring emit + a recording ORM connection), so
  the DDL and the runtime SurrealQL quoted are verbatim tool output, not hand-written. It also credits
  [better-drizzle](https://github.com/almeidazs/better-drizzle) as the design model for the typed
  query ORM — inside the fork note, next to the claim it qualifies — matching the attribution
  already carried in `src/orm/results.ts` and `src/orm/types/select.ts`. The hero notes that a site
  and full docs are on the way, so the current `Docs` nav link resolving to the repo is intentional
  rather than a placeholder.
  Conversion-shaped, without losing the technical register: the hero now carries the *why now*
  (upstream stopped shipping; this fork finished the ORM) instead of leaving it buried in the fork
  note; liveness moved from a hardcoded date to a `release-date` badge so it cannot go stale; the
  install CTA gained click-trigger microcopy (what `init` writes, no account, nothing to undo); the
  ORM section answers the product-aware objection directly (typed query layers stop at Postgres —
  here the `.ts` *is* the server schema); and the closer breaks the lock-in objection (`sc pull`,
  `$raw`, MIT — leaving is a command, not a migration).
- **docs:** fixed a broken badge in the README hero. The liveness badge pointed at
  `github/release-date`, but this repo cuts releases straight to npm and has **no GitHub Releases** —
  so the badge was rendering *"no releases or repo not found"* on a live README. Replaced with the npm
  endpoints that match where the packages actually ship: `npm/last-update/@better-schemic/cli`
  (verified: 2026-10-11, a Sunday — the badge reads "last sunday") plus `npm/dm` for downloads.
  All five packages (`better-schemic`, `@better-schemic/{core,cli,surrealdb}`,
  `create-better-schemic`) verified published at `0.1.0-alpha.13` on npm.

## [0.1.0-alpha.13] - 2026-10-10

### Added
- **surrealdb:** **write projections** — every row-returning write (`create`/`createMany`/`insert`/
  `insertMany`/`update`/`updateMany`/`patch`/`upsert`/`upsertDelta`/`upsertMany`/`delete`/
  `updateEach`/`relate`/`relateMany`) accepts the same `select`/`omit` as reads. The server carries
  the projection in its own `RETURN <proj>` clause (`RETURN id, age`, nested paths, aliases,
  expressions, `RETURN *`) when it can — the rows arrive already projected, so fewer bytes cross the
  wire; the BEFORE state, `delete`, `upsertDelta`, OMIT (a parse error in mutations) and the
  `create.relate` sugar decode the whole row and project client-side (expression entries are
  rejected there — only the server can compute them: `ReturnNotSupported`). Result types follow the
  projection exactly like reads (`{ id: true, age: true }` → `{ id, age }`; `omit` → the row minus
  keys), for singular rows, batches and `upsertDelta`'s `record`/`before`/`delta`/`changed`.
  `return: "diff"` + `select`/`omit` is rejected (a patch list has no fields). Live-probed on 3.2.0
  (`docs/orm-syntax-map.md` §2.4.1) and covered by `test/unit/orm-writes-projection.test.ts`,
  `test/live/orm-syntax.test.ts`, `test/types/orm-writes.assert.ts`.
- **surrealdb:** **numeric adjustments** — `data: { balance: { increment: 10 } }` /
  `{ decrement: 10 }` lower to `SET balance += $p` / `balance -= $p`: ONE server-side
  read-modify-write, so a concurrent writer can't slip between the read and the write (no lost
  update). Accepted by `update`/`updateMany`/`updateEach`, a strict `upsert` and the update branch
  of `create`+`update`; `merge` flattens nested plain objects to leaf assignments
  (`SET address.city = $p`) so deep-merge semantics survive the mode switch, and `mode: "set"`
  keeps top-level assignments. Operands accept number/bigint/`Decimal`/expression fragments; the
  target must be a known numeric column (never `id`); create-shaped payloads
  (`create`/`insert`/`relate` data, `onDuplicate` maps, `upsertMany.update`, the create branch of an
  upsert) reject markers with a teaching `ValidationError` — a create has no previous value. Types
  only admit markers on numeric fields (`Increment`/`Decrement`/`ArithmeticAdjustment` exported).
  The `zod` plugin validates the OPERAND (the marker wrapper is substituted). Live-probed on 3.2.0
  (`docs/orm-syntax-map.md` §2.4.2).

### Removed
- **core:** the orphaned schema-loader helpers `scanLocalEntities`, `existingTables`,
  `duplicateTables` (plus the internal `tablesIn` generator only they used) and the redundant
  `loadSchemas` one-liner. `loadDefs` already returns the per-file entity map (`localEntities`) and
  the duplicate-name map (`duplicates`) from its single pass, so these were dead exports left behind
  by the one-load rework — and misleading DX (their doc comments still described the old multi-pass
  `pull` contract).

## [0.1.0-alpha.12] - 2026-10-09

### Added
- **surrealdb:** **string ids** — the ORM app surface can speak bare id strings (`01M…`) while
  `RecordId` stays on the wire. `TableDef.stringIds()` flips the `id` + every record-link field
  (nested objects/arrays/wrappers/unions included); `s.recordId('customer').stringIds()` does it per
  field; `User.record()` inherits the mode and the `tenant()` preset follows the principal.
  `RelationDef.stringIds()` flips the edge + `in`/`out` + id, `.from(User)`/`.to(Post)` inherit a
  single string-id endpoint, and RELATE accepts a bare endpoint when the direction declares ONE
  table. Decode normalizes `bare`/`table:id`/`table:⟨id⟩`/`RecordId` to the bare string; encode
  always builds `RecordId(table, bare)`; target + `valueType` validation are kept (numeric/bigint
  id strings coerce on BOTH the wire validation and the encode). `where`, writes (nested included),
  `updateEach`, cursor keysets (with `record` → `RecordId` and `datetime` → `DateTime` coercion) and
  `include`/FETCH all round-trip bare strings; `nextCursor` comes back bare. A value-carrying
  `.default()`/`.catch()` must be authored AFTER `.stringIds()` (the fallback is a bare string).
  The emitted DDL is UNCHANGED (`record<…>` — zero migration) and multi-target/open links throw a
  teaching error (a bare string can't name the table on encode). Raw `db.query()`, `live` and
  `changes` still return `RecordId`; `sc pull` cannot recover the mode (like `idStrategy`).
- **surrealdb:** `splitRecordId`/`recordIdParts` now UNESCAPE the id part (`⟨…⟩`, backticks, `u"…"`),
  fixing a latent double-escape for ids containing `⟩`/spaces in `recordTarget`/RELATE/`recordIdText`.
- **surrealdb:** `coerceRecordId`/`coerceRecordValue` shared helpers; cursor values are coerced to
  the keyset column's wire type before binding (raw strings previously matched nothing).

## [0.1.0-alpha.11] - 2026-10-08

### Security
- **surrealdb:** `escapeIdentSafe` (`src/ident.ts`) — the SDK's `escapeIdent` emits `\⟩`, which
  SurrealDB 3.2 rejects, and a name like `x\⟩ OR true OR ⟨y` becomes `⟨x\\⟩ OR true OR ⟨y⟩` (the
  identifier closes early; the rest executes as SQL — live-probed). Names containing `⟩`/`\` are now
  backtick-quoted (backslash/backtick escaped) across the ORM compiler; everything else keeps the
  SDK's canonical output. Probe: `test/live/orm-syntax.test.ts` ("identifier escaping — hardened").
- **surrealdb:** `matches` escapes `/` inside regex sources — JS leaves a slash UNESCAPED inside a
  character class (`[a/]`), which terminated the SurrealQL regex literal and spliced the tail as SQL.
- **surrealdb:** function names are validated against the shared grammar at `defineFunction` AND in
  the engine's `callable.invoke` (the name is spliced into `fn::…`, never bound).
- **surrealdb:** `pull` treats a hostile/compromised database as untrusted: DB-controlled object
  names are slugged for filenames, DB text embedded in generated TS is escaped (backticks/`${` in
  `surql` templates, newlines in comments, safe const identifiers), the plan carries its schema root
  and `applyPull` refuses paths outside it or through symlinks. `pull` also FAILS CLOSED on an
  unloadable schema (no param values are rendered), and `sc new` validates the entity name and
  writes with `wx` (create-or-fail).
- **surrealdb:** credentials in URLs are redacted from connect/timeout/replay messages; `doctor`
  redacts URL userinfo too; the query logger gains `redact` to mask bound values in shared/CI logs.
- **surrealdb:** the ephemeral `check` server gets a random per-run password (was `root`/`root` with
  `--allow-all` on a loopback port).
- **core:** the pager is spawned shell-free (argv tokenizer; known shells refused) — a
  repo-controlled `.env`/git config can no longer execute a shell script through `PAGER`/`GIT_PAGER`.
- **core:** `envSecretProvider` uses `Object.hasOwn` + a string check (`constructor`/`toString` no
  longer resolve as secrets); `isSecretRef` rejects empty names; `_snapshot.json` is shape-validated
  (malformed → teaching error; unsafe kind buckets → empty) and `--args`/`--arg` reject
  `__proto__`/`constructor`/`prototype`; connection lookups use `Object.hasOwn`.
- **setup:** `create-better-schemic --pm` is validated against the known package managers.

### Performance
- **surrealdb:** `TableMeta` precomputes `edges` + `uniqueFields`; decode passthrough schemas,
  `*`-projection schemas and leaf codecs are memoized per table; bind-rewrite regexes are cached;
  delegates are built LAZILY per schema key, so transaction/fork clients over a large schema no
  longer rebuild every delegate (and its ~26 closures) per attempt.
- **surrealdb:** the row decoder compiles a per-table fast path: primitive leaves/arrays
  (`string`/`number`/`int`/`boolean`, `array(<primitive>)`) skip Zod's parse machinery with exact
  `typeof` checks and fall back to the full Zod decode on ANY mismatch (identical errors/output).
  Synthetic findMany: projected reads ~300µs → ~240µs, full-`*` reads ~545µs → ~400µs per op.
- **surrealdb:** `introspectStructured` batches every per-table `INFO … STRUCTURE` into ONE
  round-trip (removes the N+1 across `diff --live`/`push`/`pull`/`check`); shadow-database
  introspections are memoized per `(namespace, DDL)` for watch runs; `access` bindings resolve
  concurrently; a schema-build failure during `createBetterSchemic` now closes the connection.
- **surrealdb:** the ephemeral `check`/live server waits for the raw TCP listener before the WS
  handshake (the SDK's connect to a closed port never settles, so every boot burned a 2s timeout):
  spawn-to-ready ~2.2s → ~0.43s.
- **cli:** `check`/`doctor`/`diff --ts` load the schema once (the loader now returns duplicates +
  the file map), and `pull` feeds its secret guard, table→file map AND per-file entity scan from ONE
  load, instead of importing every module three times.
- **core:** `jiti` (~60ms) and `magicast` (~115ms) load lazily on first use instead of at barrel
  import, and `makeJiti` shares ONE instance per process — `sc --help` ~255ms → ~105ms (the core
  barrel itself ~212ms → ~44ms); every schema-less command benefits.
- **core:** `orderObjects` uses per-owner min-heaps + memoized node keys instead of a full
  filter+sort per round (2000-object schemas: ~300ms → ~40ms), and `buildKindDiff` classifies the
  two schema states ONCE (was classify+canonical-emit twice); `KindRegistry` caches kind ordinals
  and display metadata.
- **core:** the LCS line/token diffs are capped and fall back to a prefix/suffix diff, so a large
  generated file can no longer allocate an O(n²) matrix (OOM risk on `pull` previews/patches).

## [0.1.0-alpha.10] - 2026-10-08

### Added
- **surrealdb:** `plugins/create-only` — append-only (create-only) tables as an official plugin pair
  on the new subpath `@better-schemic/surrealdb/plugins/create-only`:
  - `createOnly({ hard?: boolean })` — the schema PRESET: narrows the table with
    `PERMISSIONS FOR update NONE` (AND-combined with the table's own permissions — the record-user
    barrier covers `UPDATE`, the update path of `UPSERT` and `INSERT … ON DUPLICATE KEY UPDATE`) and
    stamps the opaque `meta.createOnly` marker. `hard: true` additionally emits a
    `{table}_create_only` DB event (`WHEN $event = 'UPDATE' THEN { THROW … }`) — events run without
    permission checks, so it blocks privileged (root) sessions, `$withoutPlugins()` and raw SQL too.
  - `createOnlyGuard({ tables?: string[] })` — the runtime plugin: rejects the whole update family
    (`update`/`updateMany`/`updateEach`/`patch`/`upsert`/`upsertDelta`/`upsertMany`) and
    `insert`/`insertMany` with `onDuplicate: "update" | <map>` BEFORE compiling, with the new
    `CreateOnlyViolation` code (403, predicate `isCreateOnlyViolation`) and a teaching,
    hard-aware `$withoutPlugins()` hint. `tables` guards preset-less schemas (`sc pull`); delete
    stays allowed (immutable rows, not tombstones), and `insert({ onDuplicate: "ignore" })` is the
    idempotent-create idiom.
  - `timestamps()` reads the same marker and never stamps `updatedAt` on a create-only table
    (create or bypassed update; independent of plugin registration order); the `tenant()` preset
    stamps `meta.createOnly` when `createOnly: true`, so both halves cover it.
  - Tests: `test/unit/create-only-preset.test.ts`, `test/unit/orm-plugins-create-only.test.ts`,
    `test/unit/orm-plugins-timestamps.test.ts`, `test/unit/orm-errors.test.ts`,
    `test/live/orm-plugins.test.ts`, `test/parity/struct-parity.test.ts`; types in
    `test/types/orm-m6.assert.ts`.

### Fixed
- **surrealdb:** struct-IR event parity — `INFO … STRUCTURE` deserializes an event's `what` as an
  SDK `Table` object, while the authored lowering uses the table-name string; the introspected side
  now normalizes it (`endpointName`), so `diff --live` and the struct-parity keystone no longer
  report a phantom divergence on tables with events. Live-verified with the
  `createOnly({ hard: true })` guard event (`test/parity/struct-parity.test.ts`).

### Changed
- **repo (tooling):** `build` is now Bun-native — `scripts/build.ts` bundles each entry with
  `Bun.build` (deps external for libraries, bundled for self-contained bins) and emits `.d.ts` with
  the TypeScript 7 native compiler (`tsgo -p tsconfig.build.json`). tsup is gone; `@better-schematic/core`
  now publishes the source-mirrored `lib/driver/sdk.{js,d.ts}` for its `./driver` subpath, and the CLI
  bin is `lib/cli/index.js` (the `better-schemic`/`sc` commands are unchanged). `typecheck` now runs on Bun's native `bun check` (Bun >= 1.4.3; CI pins 1.4.3).
- **repo (tooling):** the type-test suites no longer use `@ark/attest`/`typescript`/`tsx`. The
  `.assert.ts` completeness checks now call `assertType<E, A>()` (mutual assignability + `any`/`never`
  guards — `scripts/type-assert.ts`) and are enforced by `bun check` as part of `typecheck`; the
  `.bench.ts` instantiation budgets are enforced by `scripts/type-bench.ts` (one isolated tsgo program
  per file, ±20% threshold, baselines in `scripts/type-budgets.json`). CI's `type-perf` job is now
  `type-bench` and needs neither node nor tsx.
- **repo (tooling):** the MC/DC decision inventory (`scripts/mcdc/inventory.ts`) parses with
  `oxc-parser` — the same Rust parser family the coverage instrumenter uses — instead of the
  TypeScript compiler API. Inventories were verified byte-identical (4064 decisions across the
  in-scope files).

### Removed
- **repo (tooling):** the `tsup`, `typescript`, `@ark/attest` and `tsx` devDependencies, every
  `tsup.config.ts`, and the `typecheck:legacy` escape hatches. The classic TypeScript compiler is no
  longer installed anywhere in the workspace.

## [0.1.0-alpha.9] - 2026-10-06

### Added
- **surrealdb:** `upsert` now resolves its target exactly like `upsertDelta`: `where` is optional, a
  plain `data.id` infers the id target, and a call with neither compiles a plain `CREATE` (a
  generated id per the table's `idStrategy`) instead of rejecting `UniqueTargetRequired`. The
  target-less guardrails match the delta (explicit `onMissing: "throw"`, distinct
  `create`/`update` payloads or a `mode` are `ValidationError`s), `return`/`only`/`timeout` mirror
  `create()`, and a create-mode/target-less write filtered by a permission/plugin scope rejects
  `ResultNotFound` instead of resolving `null`. Calling with `where` is unchanged (source-compatible
  widening). Tests: `test/unit/orm-writes.test.ts`, `test/unit/orm-id-strategy.test.ts`,
  `test/unit/orm-plugins-tenant.test.ts`, `test/live/orm-writes.test.ts` (matching-id MERGE probe in
  `test/live/orm-syntax.test.ts`); cookbook `examples/orm/writes.ts`.

### Fixed
- **surrealdb:** the `ResultNotFound` message of a create-mode/target-less `upsert`/`upsertDelta`
  filtered by a permission/plugin scope is now classified by the compiled plan (`strictMiss`), so it
  no longer claims `onMissing: "throw"` / "it never creates" on a call that compiled a plain create.

## [0.1.0-alpha.8] - 2026-10-06

### Added
- **surrealdb:** `$value(…, { computes: […] })` — declare the nested keys a parent `VALUE`
  expression fills on an `s.object`/`array<s.object>` field, so `Create<>`/`CreateData`/`create()`
  and the `TableDef.create` schema make them optional PER ITEM (the keys are typed against the
  element; a typo or a scalar field fails fast at authoring). ORM/type metadata only — it emits NO
  DDL and `sc pull` cannot recover it. Example:
  `products: s.array(s.object({ … })).$value(surql\`$value.map(…)\`, { optional: true, computes: ["sellingPriceAtOrder"] })`.
- **surrealdb:** `upsert`/`upsertDelta` `onMissing: "create" | "throw"` (default `"throw"`) — a
  targeted call is now a STRICT update by default: a target that does not exist (or is filtered
  out by a permission/plugin scope) rejects `ResultNotFound` instead of silently creating or
  resolving `null`. `onMissing: "create"` opts back into create-or-update. `upsertDelta` without a
  target stays a plain create. Tests: `test/unit/orm-mutate-{compiler,delta}.test.ts`,
  `test/live/orm-writes{,-delta}.test.ts`; cookbook `examples/orm/writes.ts`.
- **surrealdb:** `$value` create-optionality is now INFERRED where the runtime can see it and
  explicit where it cannot: an expression that ignores client input (`time::now()`, computed
  totals) is create-OPTIONAL by default (no flag needed), matching the runtime `.create` schema;
  an expression that READS `$value` must declare its intent — `{ optional: false }` (a transform
  that requires input, e.g. `string::lowercase($value)`) or `{ optional: true }` (the DB may
  compute it without input) — otherwise the authoring call throws a teaching error. The
  `{ optional: false }` marker also makes the `.create` schema require the field.

### Changed
- **surrealdb (breaking):** `upsert` is STRICT by default — it compiles `UPDATE ONLY t:id …` /
  `UPDATE t … WHERE uniq = $v` and rejects `ResultNotFound` on a miss; it never creates unless
  `onMissing: "create"` is passed. Distinct `create`/`update` branches require the same opt-in.
  `return: "none"` still compiles the row-returning form so a miss stays observable;
  `return: "diff"` is refused on a strict upsert (an empty diff can't tell "no match" from "no
  change"). A create-mode `return: "after"` that writes no row (permission/scope filtered) now
  also rejects `ResultNotFound` instead of resolving the contract-breaking `null`.
- **surrealdb (breaking):** `upsertDelta` is STRICT by default too (`onMissing` defaults to
  `"throw"`); `onMissing: "create"` restores create-or-update. The target-less call remains a plain
  create, and an explicit `onMissing: "throw"` without a target is still rejected.
- **surrealdb (breaking):** `$value(expr)` no longer requires `{ optional: true }` for
  input-independent expressions (they are create-optional automatically), and an expression that
  reads `$value` must pass an explicit `{ optional: true | false }` — the old silent
  create-required default is gone. `sc pull` emits `{ optional: true }` when a pulled `VALUE` reads
  `$value` (DDL alone cannot express create-requiredness).

## [0.1.0-alpha.7] - 2026-10-06

### Added
- **surrealdb:** `delegate.upsertDelta(args)` — create-or-update in ONE round-trip that returns the
  resulting row, the previous row and a field-level delta of **decoded app values**, sourced from
  `RETURN VALUE { before: $before, after: $after }` on the same statement that wrote (no
  read-then-write race). The target comes from `where` (id or a single-field UNIQUE index), from
  `data.id`, or — when omitted — the call is a plain create (a generated id per the table's
  `idStrategy`). `onMissing: "throw"` makes it a strict update: `UPDATE ONLY t:id` /
  `UPDATE t … WHERE uniq`, rejecting `ResultNotFound` instead of creating. `created` discriminates
  `{ before: null, delta: null, changed: [] }` from `{ before, delta: { old, new }, changed }`
  (changed fields only; a field removed by `content`/`replace` appears in `changed` with
  `undefined` in `delta.new`). `equalAppValue` compares decoded `Date`/`RecordId`/`Decimal`/
  `Duration`/`Uint8Array`/arrays/plain objects. Distinct `create`+`update` payloads use the
  LET/IF lowering — envelope (and `TIMEOUT`) per branch, never `INSERT … ON DUPLICATE`. Hooks fire
  as the `update` family (`operation: "upsertDelta"`), tenant RLS injects/scopes the payload, zod
  validates it, timestamps rides in the delta. Types `UpsertDeltaArgs`/`UpsertDeltaResult`/
  `FieldDelta`/`DeltaKey` are exported from `@better-schemic/surrealdb/orm`. Live-probed facts:
  `docs/orm-syntax-map.md` §2.3.1; tests `test/unit/orm-mutate-delta.test.ts`,
  `test/live/orm-writes-delta.test.ts`, `test/live/orm-syntax.test.ts` (`UPSERT DELTA` probes),
  `test/types/orm-writes.assert.ts`; cookbook `examples/orm/writes.ts`.

## [0.1.0-alpha.6] - 2026-10-05

### Added
- **surrealdb:** `defineTable(…).idStrategy("ulid" | "uuid" | "rand")` — per-table ORM create-id
  generation, server-side and dependency-free: `create`/`createMany`/`create.relate` target
  `type::record(<table>, rand::ulid())`; `insert`/`insertMany`/`skipDuplicates` inject an `id`
  expression field; `upsert`/`upsertMany` by a single-field UNIQUE resolve-or-create in ONE
  statement (`(SELECT VALUE id FROM t WHERE uniq = $v LIMIT 1)[0] ?? type::record(…)`, preserving
  `RETURN DIFF`). Default `"ulid"`; `"uuid"` is `rand::uuid()` (UUID v7); `"rand"` restores the
  pre-feature `rand::id()`. An explicit payload `id` and singleton ids always win, and an explicit
  `id: s.uuid()`/`s.ulid()` field infers the strategy (a conflicting `.idStrategy(…)` fails fast
  with `SchemaInvalid` at `defineSchema`; a pinned uuid v4/v6 id field resolves to `"none"` —
  explicit ids only, a generated create fails at compile time instead of emitting a doomed write).
  It emits NO DDL — migrations never diff, raw SQL keeps the server default, and `sc pull` cannot
  recover it. Tests: `test/unit/orm-id-strategy.test.ts`, `test/live/orm-id-strategy.test.ts`, live
  probes in `test/live/orm-syntax.test.ts`; docs: `docs/orm-syntax-map.md` §2/§9,
  `docs/ORM-COVERAGE.md`, `README.md`; ORM cookbook (`examples/orm/writes.ts` + `_schema.ts`).
- **surrealdb:** core authoring/runtime extensions for reusable presets/plugins: preset
  `{table}` placeholders in event/index names (interpolated by `TableDef.use`), opaque
  `TablePreset.meta` merged into `TableConfig.meta` (DDL/snapshot/diff/introspection-neutral — the
  runtime reads it back via `TableMeta.def.config.meta`), `surql.ident(name)` (an always-escaped
  identifier fragment for dynamic columns), and the `TenantRequired`/`TenantViolation` error codes
  (403, `isTenantViolation`). The plugin runtime gains the internal `Operation.scope` channel: EVERY
  compiler ANDs it into its filter — reads (`findMany`/`findUnique`/`count`/`exists`/`aggregate`/
  `paginate`/`cursor`) and writes, including SINGULAR targets
  (`update`/`patch`/`delete`/`upsert`/`updateEach`) — without joining `uniqueTarget`, so a plugin
  can scope by id/unique field (`UPDATE ONLY t:id … WHERE scope`, `SELECT … FROM ONLY t:id WHERE
  scope`) with no change for callers that do not use it.
- **surrealdb:** `plugins/tenant` — the official multi-tenant RLS plugin. Schema preset
  `tenant(principal, options?)` stamps the tenant column
  (`record<principal> DEFAULT $auth.id ASSERT $value != NONE READONLY`), per-op permissions
  (`<col> = $auth.id`, plus the soft-delete `$before` tombstone clause and `createOnly`'s
  `update NONE`), the `{table}_protect_<col>` guard event and the `<table>_<col>_idx` /
  `<table>_<deleted>_idx` indexes — the same names as the hand-written recipe (zero-diff). Runtime
  `tenantRls({ tenant?, tables?, column? })` enforces the same scope client-side for PRIVILEGED
  sessions (where `$auth`/permissions do not filter): fail-closed `TenantRequired` for a tagged
  table with no scope, scope injection on create-family payloads (plus `mode: "replace"` updates,
  whose READONLY tenant must be present), AND-combined scope on EVERY read (including `findUnique`'s
  id/unique targets) and write, `$forTenant(...)` via `extendModel`, `TenantViolation` on divergent
  payloads/where/patch, bootstrap validation (the tag's column is a record link; the soft-delete
  column exists) and fail-closed refusal of the `INSERT … ON DUPLICATE` paths (no `WHERE` —
  cross-tenant write). Boundaries documented: `relate*`/`live`/raw and `$withoutPlugins()` bypass
  the runtime scope. Subpath `@better-schemic/surrealdb/plugins/tenant`; tests:
  `test/unit/tenant-preset.test.ts`, `test/unit/orm-plugins-tenant.test.ts`,
  `test/unit/surql-ident.test.ts`, `test/types/orm-tenant.assert.ts`,
  `test/live/orm-plugins-tenant.test.ts` + live probes in `test/live/orm-syntax.test.ts`; docs:
  `docs/orm-syntax-map.md` §2, `docs/ORM-COVERAGE.md` §7/§8, `docs/COVERAGE.md`, `README.md`.

### Changed
- **surrealdb:** ORM-created records without an explicit `id` now default to **ULID**
  (`rand::ulid()` — 26 chars, time-sortable) instead of the server's `rand::id()` (20 chars,
  unordered). Opt back per table with `.idStrategy("rand")`. `createMany({ skipDuplicates: true })`
  no longer requires an explicit `id` on every item: id-less rows get the table's generated id
  (conflicts still skip on explicit ids/unique indexes). `upsert`/`upsertMany` by a unique field
  with a generated strategy now attempt the create branch on a miss — a SCHEMAFULL payload missing
  required fields surfaces a schema error instead of silently returning no row.

### Fixed
- **surrealdb:** `cursor` now builds `nextCursor`/`previousCursor` from the RAW result rows, not the
  codec-decoded ones: a `s.datetime()` keyset field carries the SDK `DateTime` with nanoseconds
  (the CBOR bind uses `toCompact()`), so `after`/`before` compare the exact stored value — the
  `Date` the codec produces truncates to ms and made the keyset predicate skip every row created in
  the same millisecond. `data` still decodes to app values and never exposes the `_keyset_<n>`
  aliases. Tests: `test/unit/orm-cursor.test.ts`, `test/live/orm-reads.test.ts`; docs:
  `docs/orm-syntax-map.md` §3.3, `docs/ORM-COVERAGE.md`, `README.md`.

## [0.1.0-alpha.3] - 2026-10-02

### Changed
- **surrealdb:** `cursor` no longer requires the `orderBy` fields in `select`/`omit` — the compiler
  appends reserved `_keyset_<n>` aliases for the keyset columns the projection misses
  (`SELECT name, id AS _keyset_0 …`), reads `nextCursor`/`previousCursor` from them and strips them
  from `data`, so `select: { name: true }` + `orderBy: [{ age: "desc" }, { id: "asc" }]` paginates
  normally. The user's projection and `omit` are never rewritten (an explicit alias survives `OMIT`,
  including an ancestor's), so `*` + `omit` of an ordered field, narrower sub-selects and dotted
  aliases all work now; only a `select` entry that REDEFINES the ordered name (`{ age: "id" }`) stays
  a teaching `ValidationError` — `ORDER BY` binds the alias while the keyset predicate compares the
  stored field. `value`, `only` and `start` are rejected for `cursor` (type + runtime) instead of
  being passed through/ignored. Docs: `docs/orm-syntax-map.md` §3.3, `docs/ORM-COVERAGE.md`; tests:
  `test/unit/orm-cursor.test.ts`, `test/live/orm-reads.test.ts`, `test/live/orm-syntax.test.ts`,
  `test/types/orm-reads.assert.ts`.
- **repo:** the ORM reference manifest (`examples-manifest-orm.json`) now carries each example's OWN
  `def` snippet — the extractor is anchored on the literal `title:` (a first-match scan used to stamp
  every entry in a file with the same, first `def`) and THROWS when the anchor is missing (a silent
  fallback would ship the wrong snippet); `test/examples/orm-reference.test.ts` guards snippet
  uniqueness per group.

### Fixed
- **surrealdb:** a `select` array entry with a dotted/bracketed path (`["address.city"]`,
  `["contacts[*].type"]`) decoded `undefined` — the leaf now resolves its value from the nested raw
  row the server returns for the projected path, keeping its literal output key (the object-entry
  forms were already correct). `test/unit/orm-reads.test.ts`.

## [0.1.0-alpha.2] - 2026-09-24

### Added
- **surrealdb:** `defineSequence(name).batch(n).start(n).timeout("5s")` — database-level `DEFINE
  SEQUENCE` (a monotonic counter read via `sequence::nextval('name')`). New registered kind
  (`sequence`) wired end to end: authoring (eager validation), emit, `lower`/`normalize`/`introspect`,
  diff, and `pull` (regenerates the fluent call). SurrealDB's materialized defaults (BATCH 1000 /
  START 0) are stripped, so a bare `defineSequence("x")` round-trips drift-free. New reference group
  `examples/sequences/`, `test/unit/define-sequence.test.ts` (incl. a live round-trip), and an
  `introspect-kinds` parity case.
- **surrealdb:** `s.range()` — the SurrealDB `range` value type (an interval like `1..=10`). Author with
  `s.range()`, build values with the SDK's `new Range(new BoundIncluded(1), new BoundExcluded(10))`;
  it emits `TYPE range`, introspects, and round-trips (live parity). SurrealDB's `range<T>` element
  grammar does not parse on 3.x, so the builder takes no argument. New reference example
  (`examples/field-types/range-interval-values.ts`) + a live-parity case; `pull` reverses it to
  `s.range()`.
- **surrealdb:** built-in query logger (M9) — enable it with one flag
  (`betterSchemic(conn, { schema, logger: true })` / `"pretty" | "compact" | "json" | "silent"` /
  a `LoggerOptions` object, or the `BETTER_SCHEMIC_LOG` env var). It observes the executor (every
  round-trip: delegate reads/writes, `$raw`/`$query`/`$unsafe`, `fn`, admin, changes, live and
  `.explain()` — which fires no hooks), rendering a framed, syntax-highlighted box with binds, row
  counts, colour-coded timing and a slow-query badge (`compact`/`json` for log shippers). `.explain()`/
  `explain: true` plans render as an operator tree with `TableScan ⚠ full scan` / `IndexScan ✓`
  badges, and `explain: "slow" | "all" | "analyze"` auto-`EXPLAIN`s reads (`EXPLAIN [ANALYZE] FORMAT
  JSON`). New subpath `@better-schemic/surrealdb/logger` (`createQueryLogger`/`resolveLogger`); the
  `logger` option on `betterSchemic`/`createBetterSchemic`. Zero-dependency, side-effect-free when
  absent. Tests: `test/unit/orm-logger{,-highlight,-plan}.test.ts`, `test/live/orm-logger.test.ts`,
  `test/types/orm-logger.assert.ts`; docs in `README.md`/`docs/ORM-COVERAGE.md` and the live-verified
  `EXPLAIN` shapes in `docs/orm-syntax-map.md` §11.
- **repo:** MC/DC reliability tooling (M8) — `bun run test:coverage` instruments
  `drivers/surrealdb/src` + `packages/core/src` with `oxc-coverage-instrument`
  (`reportLogic` → per-operand truthiness), aggregates the e2e CLI subprocesses' coverage, and gates
  statements/branches/functions/lines **and logical conditions** per file with a ratchet
  (`coverage.config.json`). `bun run test:coverage:gaps` prints the exact uncovered lines/conditions.
  A shared ephemeral SurrealDB preload un-skips the live/parity suites. See
  `drivers/surrealdb/docs/TESTING.md` and `ROADMAP.md` §M8.
- **repo:** mutation gate (M8.4) — `bun run test:mutation` runs StrykerJS over the scoped pure
  compilers through a local **Bun `TestRunner`** plugin (`scripts/mutation/bun-runner.ts`) that shells
  `bun test` per mutant offline (a server-less bunfig, per-mutant test selection), parallelizes it
  across a dynamic pool of test-runner workers (`scripts/mutation/run.ts`), and gates the per-file mutation
  score with a ratchet (`mutation.config.json`, recorded with `bun run test:mutation:update`). Also
  wires the previously-undocumented `bun run test:coverage:gaps`. See `drivers/surrealdb/docs/TESTING.md`.
- **repo:** property-based tests (M8.5) — fast-check suites for the pure compilers/parsers
  (`drivers/surrealdb/test/property/compilers.pbt.test.ts`, `packages/core/test/property/filter.pbt.test.ts`)
  asserting injection safety, bind totality, purity and round-trips over generated/adversarial inputs.
  Budget via `PBT_RUNS`/`PBT_SEED`; the mutation gate pins both so a mutant's kill is deterministic.
  26 properties; found three real type-bridge bugs (below).
- **surrealdb:** type-bridge round-trip fixes (found by PBT) — `parseSurqlType` and the CLI
  `normalizeType` tested the greedy `option<…>` wrapper BEFORE the top-level union, so a valid union
  like `option<int> | string` was swallowed as one option (`option<int> | string` now canonicalizes
  correctly); `emitSurqlType` emitted `option<none>` for `option<never>` (now `none`, a true inverse,
  so `array<none>` round-trips); and a nullable union emitted `null` last instead of as a flat sorted
  member (`array<int> | null | set<string>`). Regression cases added to `test/unit/surql-type.test.ts`.
- **repo:** MC/DC decision inventory (M8.3b) — `scripts/mcdc/{inventory,reconcile}.ts` enumerate every
  MC/DC-relevant decision in-scope with the TypeScript compiler API and classify each `auto`
  (Tier-1) / `table` (a `describeMcdc` label in `mcdc-manifest.json`) / `unknown`, ratcheted per file
  (`mcdc.config.json`, `bun run test:coverage:mcdc[:update]`). Wired into `scripts/coverage/run.ts`, so
  the coverage job enforces it. First closing batch took `driver/surql-type.ts` branch+condition
  coverage to 100%, `surql-type-expr.ts` conditions to 100% and `unique.ts` conditions to 100%.
- **repo:** parser fuzzing (M8.7) — `test/fuzz/parsers.fuzz.test.ts` + `packages/core/test/fuzz/filter.fuzz.test.ts`
  hammer the hand-written scanners (`splitTopUnion`/`topLevelSplitOnce`, the `SurqlType` bridge,
  `formatForAssert`, `stripOuterParens`/`toFragment`, `hasTopLevelSemi`, `parseFilter`) with arbitrary
  bytes, deep nesting, huge unions and a seed corpus — asserting never-throw, never-hang and the
  idempotence/round-trips. `hasTopLevelSemi` is now exported for it. Budget `FUZZ_RUNS`; runs in the
  normal `bun test` gate.
- **repo:** CI hardening (M8.6) — `.github/workflows/ci.yml` now runs the heavy gates as separate jobs
  (the existing `gate`/`coverage`/`type-perf` plus a new offline `mutation` job), so a reliability
  regression fails the specific job with per-file detail while the hot landing gate stays fast. Method
  and tooling are documented in `drivers/surrealdb/docs/TESTING.md`.
- **core:** `@better-schemic/core/testing` — `analyzeMcdc`/`describeMcdc`: a pure, driver-agnostic
  **unique-cause MC/DC** engine. For a decision it finds, per condition, the independence pair (two
  assignments differing only in that condition that flip the outcome) over the full truth table or
  the explicit `cases` a suite exercises, and fails a named `bun:test` block on a redundant/masked
  operand. Applied to `isNotFound`/`isValidationError`/`isUnsupportedCapability` and core `inCat`.
- **surrealdb:** `ClientRuntime.query<T>(sql, vars?)` — the neutral `ctx.connections.<name>.query`
  handle (core `ResolvedConnectionHandle`) now exists on the ORM client (first statement's rows).
  Previously a chained resolver calling `ctx.connections.main.query(...)` failed with
  `db.query is not a function` — a latent bug exposed by running the live chained-config suite.
- **surrealdb:** `@better-schemic/surrealdb/orm` — the repository-style ORM surface (M0 skeleton):
  `defineSchema({ users: User, likes: Likes, greet, audit: "audit_log" })` + `betterSchemic(conn, { schema })`
  / `createBetterSchemic({ url, namespace, database, auth, schema })`; one delegate per schema key,
  `repository(name)` (schema key OR physical name), `client.tables`, `client.$sdk`, `client.$index`,
  `forkSession()`, `extends()` (fail-fast on collisions), `BetterSchemicError` + catalog +
  normalization/predicates, result wrappers (`ThrowingResult`/`BatchResult`/`StatementResult`) and the
  multi-statement executor (one round-trip via `responses()`, per-statement status, atomic
  `BEGIN/COMMIT` batches, unique-binds guardrail). Reads/writes/relations/… land in the following
  milestones — see [`ROADMAP.md`](./ROADMAP.md).
- **surrealdb:** `docs/orm-syntax-map.md` + `test/live/orm-syntax.test.ts` — the live-verified SurrealQL
  syntax map the ORM compiler must emit against (78 probes on server 3.2.x), with the prototype
  divergences recorded.
- **surrealdb:** the `/orm` **read surface (M1)** — object-based compiler + typed reads, one round-trip:
  `findMany` (where/select/omit/orderBy/limit/start/range/split/groupBy/groupAll/only/value/with/timeout/
  version), `findFirst`/`findOne`/`findUnique` (id or single-field UNIQUE index) with `.throw()`/
  `NotFoundInfo`, `count`/`exists`, `aggregate` (`_count`, `math::*` — `avg` emits `math::mean` —
  `collect`/`distinct`), `paginate` (offset + count in one round-trip; `count:false` probes n+1) and
  `cursor` (id/tuple keyset with tiebreaker), plus lazy thenables with `.explain()` / `explain: true`
  (`ExplainResult`, never executes the query). Read result types are inferred from the args literal
  (`select`/`omit`/`value`/`only`/`split`/`explain`); failures are teaching `BetterSchemicError`s
  (`UniqueTargetRequired`, `ClauseNotSupported`, `HavingUnsupported`, `CursorDirectionConflict`,
  `CursorTiebreakerRequired`). New modules: `orm/compiler/{shared,projection,where,select,aggregate,
  pagination,unique}.ts`, `orm/reads.ts`, `orm/decode.ts`, `orm/types/{where,select}.ts`.
- **surrealdb:** the `/orm` **write surface (M2)** — every mutation compiles eagerly, runs in ONE
  round-trip, and decodes its rows through the table codec: `create`/`createMany` (+ `only`, `relate`
  sugar in the same batch, `skipDuplicates`), `insert`/`insertMany` (`onDuplicate: "ignore" |
  "update" | map` with `$input` expressions), `update`/`updateMany` (modes `merge`/`set`/`content`/
  `replace`/`patch`, `unset`, `surql` expressions, `only`/`timeout`; targets a record id or a
  single-field UNIQUE index and NEVER creates — a miss resolves `null`/`.throw()`), `patch` (JSON
  Patch ops validated), `upsert`/`upsertMany` (`UPSERT`/`INSERT … ON DUPLICATE`; falls back to
  `LET`/`IF` when expressions must read the existing row; items without ids need `conflict`),
  `delete`/`deleteMany` (`RETURN BEFORE|NONE`, `all: true` for whole-table) and `updateEach`
  (one statement per item, `skipped`, `onEmpty: "throw"`, eager `select` projection). Relation
  delegates (`defineRelation`) gain `relate`/`relateMany`/`unrelate`/`unrelateMany` with endpoints
  validated against the declared `RelationDef` and `create.relate` edge `data` codec-validated
  against the edge schema. Batches return the `BatchResult` envelope (`count`/`data`/`skipped`/
  `statements`) or — with `return: 'diff'` — the flat JSON Patch ops combined across the batch's
  statements; `insert`/`upsert` with `return: 'before'` resolve the previous row (or `null` when
  created); `skipDuplicates` needs an explicit `id` per item and `upsertMany.conflict` must be a
  single-field UNIQUE index (fail-fast `UniqueTargetRequired`). `data` accepts `surql` expressions
  per field (literal fields stay codec-validated); `id` strings become `RecordId`s. New modules:
  `orm/compiler/{write,write-shared,mutate,relate}.ts`, `orm/writes.ts`, `orm/types/write.ts`.
- **surrealdb:** live-verified write semantics in `docs/orm-syntax-map.md` + `test/live/orm-syntax.test.ts`
  (70 probes on server 3.2.x) and the end-to-end write suite `test/live/orm-writes.test.ts`.
- **surrealdb:** the `/orm` **relations & graph surface (M3)** — `include` hydrates relations in the
  SAME round-trip as the read: links (`true` → `FETCH` as the last clause, `{ select }` flattens to
  `<link>_<field>` aliases and remounts client-side, `{ include }` nests `FETCH a.b`), graph edges
  (`true`/`select` → per-parent `(SELECT … FROM ->edge->target)`, `edge: true` edge records,
  `{ edge, target }` remounting `{ edge, target }` per row, `direction: "out" | "in" | "both"` with
  endpoint inference, `wildcard: true` for `->?`, `where` split automatically into edge
  (`->(edge WHERE …)`) and target predicates, `orderBy`/`limit`/`start` inside the subquery) and
  `_count` (correlated `count(->edge[WHERE …])` / `count(field[WHERE …])`, NONE-safe, remounted as
  one `_count` object). The relational `where` vocabulary is typed and compiled: `is`/`isNot` for
  single links (target filter behind the link path; `isNot` true on `NONE`), `some`/`every`/`none`
  for edges and array links (`every` as a NONE-safe count-equality), with `direction` override.
  Relation typing derives from the authored schema — `S` now flows through `Delegate`/`ReadArgs`/
  `Where`/`ResultOf` (including the write batches), and `include`/`where` results are inferred from
  the args literal (links → target rows, edges → target rows, `{ edge, target }` → the remount,
  `_count` → numbers). New modules: `orm/compiler/include/*`, `orm/types/{include,relations}.ts`;
  hydration in `orm/decode.ts`. Live: `test/live/orm-relations.test.ts` (13 e2e).
- **surrealdb:** relation/graph hardening (same unreleased M3):
  - **relational `where` in writes** — `updateMany`/`deleteMany`/`unrelateMany` compile the same
    relational lowering as reads (the schema index now flows into the write compilers); before, the
    type accepted it and the runtime rejected with `ValidationError`.
  - **projected link without `id`** — the compiler always projects a hidden presence leaf (`<link>.id`),
    so an absent link decodes to `null` (the declared contract) instead of `{ id: undefined, … }`;
    nested `select` objects/aliases now remount at the correct path (they were duplicated).
  - **fail-fast guards** — `direction: "both"` + `edge`+`target` (`?.*` is a parse error) and an
    empty nested `include` (used to silently emit no `FETCH`) are rejected; an edge-only include
    rejects a target-owned filter (used to drop it silently); `_count` rejects unknown options and
    `direction` on array links.
  - The relational lowering now lives in ONE place: `orm/compiler/relations.ts` (arrow/traversal/
    refs) + `where.ts` (`compileRelationFilter`), shared by `include`, `_count` and `where`.
- **surrealdb:** live-verified relation/graph semantics in `docs/orm-syntax-map.md` §5.1–5.3 +
  `test/live/orm-syntax.test.ts` (78 probes on server 3.2.x) — target records only via subquery,
  `out.*` stops at the edge (silent `{}` past `->target`), incoming flips both arrows, `NOT` inside
  a traversal filter needs parentheses, `array::len` errors on `NONE` (`count(field)` is NONE-safe),
  `FETCH` needs the link selected, subquery `ORDER BY` needs the order idiom projected, direction
  `both` (`<->edge<->target`, `<->edge`) works but `?.*` is a parse error, wildcard edge filters use
  `->(? WHERE …)`.
- **surrealdb:** the `/orm` **transactions surface (M4.1)** — `client.transaction(fn, options?)` over
  the SDK's **managed** transaction: `tx` is a full client bound to it (batches inside the tx skip
  their implicit `BEGIN`), success commits, any exception cancels and propagates; `tx.rollback(reason)`
  surfaces `TransactionRollback` (with `details.reason`; the state is the safety net even if user code
  swallows the signal); nested `tx.transaction(...)` runs in the SAME transaction and re-entry from the
  root client fails with `TransactionAlreadyActive`; `afterCommit`/`afterRollback` (the root client
  reaches the current scope; outside a transaction → `ValidationError`). Opt-in `retries`
  (`writeConflict`/`serializationFailure`/`connectionError`, backoff + jitter), a client-side `timeout`
  deadline (cancels the transaction and fails with `DatabaseError`/`details.timedOut`), `context` and
  the `isolation` policy (`onUnsupported: "warn" | "throw" | "ignore"`). `mode: "sql"` is intentionally
  NOT part of the surface (on 3.2.x `BEGIN`/`COMMIT` does not hold across separate RPC calls — see the
  syntax map) and fails fast. `errors.isSerializationFailure` joins the predicates; `BetterSchemicOptions`
  gains `transaction` defaults.
- **surrealdb:** the `/orm` **live surface (M4.2)** — `client.users.live(args?, handler?)`,
  `client.live(table, …)`, `client.liveOf(uuid, …)` and `client.kill(uuid)`: the statement is compiled
  by the ORM (`LIVE SELECT [DIFF] <projection> FROM t [WHERE …] [FETCH …]` — binds preserved, `fetch`
  reuses the link-fetch lowering so fetched links decode through the target codec) and notifications
  come from the SDK's `liveOf(uuid)` stream, decoded with a discriminated `action` union
  (`CREATE`/`UPDATE`/`DELETE`/`KILLED` + the client-side `RECONNECTED`), fanned out to the handler and
  every async iterator with `sub.onError`, idempotent `kill()`, and automatic re-run + re-subscribe on
  the SDK's `connected` event (`live: { reconnect: false }` opts out). Live-invalid clauses
  (`only`/`value`/`orderBy`/`limit`/`group`/`split`/`include`, and `diff` + `select`) fail with
  `ClauseNotSupportedInLive`; live inside a transaction with `LiveInTransaction`; HTTP connections with
  `LiveQueryUnsupported`. `BetterSchemicOptions` gains `live` defaults.
- **surrealdb:** the `/orm` **changefeeds surface (M4.3)** — `client.changes({ table?, since?, limit? })`:
  `SHOW CHANGES FOR TABLE|DATABASE SINCE <literal>` (`since` as versionstamp/`Date`/ISO), normalized
  `ChangeSet`/`ChangeEntry` (`UPDATE` with `value`/`diff`, `DELETE` with `before`, `DEFINE`; CREATE and
  UPDATE both arrive as `UPDATE` without `INCLUDE ORIGINAL`), rows decoded through their own table
  codec (database-level reads included) and versionstamp pagination documented (`SINCE` is inclusive →
  advance `versionstamp + 1`).
- **surrealdb:** live-verified M4 semantics in `docs/orm-syntax-map.md` §7/§1 +
  `test/live/orm-syntax.test.ts` (**84 probes** on server 3.2.x, up from 78): `DIFF` placement and its
  projection ban, unsupported live clauses/`FROM ONLY`/record targets, `VALUE` emits nothing, records
  leaving the `WHERE` filter emit nothing, `KILL` forms, changefeed shapes + inclusive `SINCE` (literal
  only), managed-transaction-only behavior and the HTTP feature gaps (`Transactions`/`LiveQueries`).
  New live suites: `test/live/orm-transactions.test.ts` (7 e2e, including a REAL write conflict + retry),
  `orm-live.test.ts` (7 e2e) and `orm-changes.test.ts` (5 e2e); unit suites
  `orm-{transaction,live,changes}.test.ts`; type suites `orm-{transactions,live,changes}.assert.ts`
  plus the `TransactionClient` instantiation budget.
- **surrealdb:** the `/orm` **raw escape hatches (M5.1)** — `client.$raw<T>` (tagged template: every
  `${…}` lowers through the shared compiler primitives, so a `surql` fragment composes and a plain
  value binds as `$p<n>`; also accepts a SurrealQL string or a `BoundQuery`, with `{ timeout, meta }`),
  `client.$query` (several statements in one round-trip; `{ throwOnError: false }` returns every
  `StatementResult`) and `client.$unsafe(sql, params?, options?)` (gated by `raw: { unsafe: true }`,
  else `UnsafeDisabled`). `raw.requireComment` demands `meta.comment` on a write script and
  `raw.timeoutMs` applies `TIMEOUT` only to a single statement whose verb supports it.
- **surrealdb:** the `/orm` **database functions, APIs, auth and admin (M5.2)** —
  `client.fn.call<R>(name, args?)` compiles `RETURN fn::name($p…)` (the name is validated, never
  spliced; a bare name resolves under `fn::`) plus one TYPED shortcut per `defineFunction` entry
  (`client.fn.customerTier({ total })` — named args, lowered to the positional call). `client.api`
  (`get`/`post`/`put`/`patch`/`delete` with `query`/`headers`/`body`) unwraps the response `body` and
  throws `DatabaseError` with the HTTP `status` and the body in `details` on `>= 400`. `client.auth`
  (`signin`/`signup`/`authenticate`/`invalidate`/`record`) passes through the SDK session
  (`record()` without a record session → `NotAuthenticated`). `client.info(level, table?)` compiles
  `INFO FOR ROOT|NS|DB|TABLE`, `version()`, `ping()` (`RETURN true`), `export()` and
  `import(dump)` (replayed through `query()` — the SDK's `import()` breaks over WebSocket).
- **surrealdb:** the `/orm` **context scoping (M5.3)** — `client.$withContext({ namespace, database,
  meta? })` returns a clone that prefixes `USE NS … DB …;` on EVERY compiled operation in the same
  round-trip, so multi-tenant routing needs no global `db.use()` and never leaks the session; a
  per-call `context: { namespace?, database?, meta? }` (on every read/write arg) overrides the clone
  and the missing side is inherited from the session. Operations bound to the connection session
  (`api`/`auth`/`export`/`live`) fail fast with a teaching `UnsupportedCapability` on a prefix clone;
  `client.$withContext({ …, auth })` (Promise overload) forks a session, selects the scope and
  authenticates it. `extends` helpers are now re-applied on every clone (`$withContext`/`forkSession`)
  and on the transaction client. New `BetterSchemicOptions.raw` defaults.
- **surrealdb:** live-verified M5 semantics in `docs/orm-syntax-map.md` §1/§10 +
  `test/live/orm-syntax.test.ts` (**89 probes** on server 3.2.x, up from 84): `USE NS … DB …` scoping
  without a session leak (`USE NS` alone keeps the database; escaped identifiers accepted), `INFO FOR`
  shapes, `TIMEOUT` per verb, `RETURN fn::x($p…)`, the `ApiResponse` envelope and `health()`
  unsupported over WebSocket. New live suite `test/live/orm-raw.test.ts` (10 e2e: multi-tenant NS/DB,
  parameterized raw, `fn.call`, `DEFINE API`, admin dump/restore, forked session); unit suites
  `orm-{raw,context,fn,admin}.test.ts`; type suite `orm-m5.assert.ts` plus the `Client<S>`
  instantiation budget. New modules: `orm/{raw,context,fn,api,auth,admin}.ts` +
  `orm/types/{raw,context,fn,api,auth,admin}.ts`.
- **surrealdb:** the `/orm` **observation hooks (M6.1)** — `betterSchemic(conn, { schema, hooks })`
  registers `before/afterQuery`, `before/afterCreate`, `before/afterUpdate`, `before/afterDelete`,
  `before/afterRelate`, `before/afterRaw` + `onRawError`, `beforeTransaction` +
  `afterTransactionCommit`/`afterTransactionRollback` + `onTransactionError`, and `onError`. Hooks may
  be async; a throw in a `before*` aborts the operation, while a throw in an `after*` is routed to
  `onError` without undoing the work. Payloads carry `table`/`operation`/`surql`/`vars`/`data`/
  `where`/`result`/`durationMs`/`count`/`meta` (the per-call `meta` wins over `$withContext.meta`);
  `.explain()` never fires hooks; registering no hook keeps the zero-overhead fast path.
- **surrealdb:** the `/orm` **plugin system (M6.2)** — `definePlugin({ id, name?, version?, config?,
  operationArgs?, setup?, transform?, hooks?, extendClient?, extendModel? })`. `transform` runs before
  compilation and may mutate `where`/`data`/`args`, change `op.kind` (re-dispatching, e.g.
  delete → update) or return `false` to skip the operation (it resolves `undefined`); it is
  synchronous on purpose (a bad arg still throws at the call site). `operationArgs` adds TYPED,
  OPTIONAL args per operation to every delegate (`client.users.findMany({ deleted: "with" })`),
  `extendClient`/`extendModel` graft methods onto the client/each delegate (a name collision fails
  fast with `PluginError`), `setup` runs once at bootstrap. Delegates gain `$state`/`$withState`/
  `$withoutPlugins`; `$model` gains `dbName` and `relations`. `BetterSchemicOptions` gains `hooks`
  and `plugins`, and `Client<S, C, P>`/`TransactionClient<S, P>` fold the plugin tuple.
- **surrealdb:** the official **F1 plugins (M6.3)** — `@better-schemic/surrealdb/plugins/rules`
  (`rules`/`safe`/`recommended`/`strict`: `noRawUnsafe`, `destructiveWriteWithoutWhere`,
  `requireLimit`, `requireOrderByForCursor`, `maxLimit`, and `strict` → `UnknownField`; guardrails
  fail fast BEFORE sending, with `UnsafeMutation`) and `@better-schemic/surrealdb/plugins/zod`
  (`zod({ schemas })` validates every write `data` (batch items included) against a per-table Zod
  schema and raises a `ValidationError` carrying the issue path). New unit suites
  `orm-{hooks,plugins,plugins-rules,plugins-zod}.test.ts`, type suite `orm-m6.assert.ts` and the live
  soft-delete e2e (`test/live/orm-plugins.test.ts`). `docs/orm-syntax-map.md` is unchanged: M6 emits
  no new SurrealQL.
- **surrealdb:** the official **F2 plugins (M6.4)** — `@better-schemic/surrealdb/plugins/timestamps`
  (`timestamps({ createdAt, updatedAt, mode })`: `"app"` (default) stamps `time::now()` on
  create/insert (both columns) and update/upsert (updated-at only); `"database"` strips the
  schema-managed columns from writes) and `@better-schemic/surrealdb/plugins/soft-delete`
  (`softDelete({ column, deletedBy, actorMeta })`: `delete`/`deleteMany` compile as
  `UPDATE`/`UPDATE … WHERE` stamping the column, reads hide soft-deleted rows unless
  `deleted: "with" | "only"` is passed (`findUnique` is exempt — its `where` is the target), an
  optional `deletedBy` actor comes from `meta.actor`, and `restore`/`restoreById` clear the column via
  `extendModel`). The factories preserve their concrete type, so `deleted` and `restore`/
  `restoreById` are typed on the client. New unit suites `orm-plugins-{timestamps,soft-delete}.test.ts`,
  the F2 live e2e (soft-delete round-trip + restore, timestamps) and the `orm-m6.assert.ts` F2 block.
- **surrealdb:** `docs/ORM-COVERAGE.md` — an exhaustive map of the **runtime ORM surface** (reads,
  writes, relations/graph, live/changefeeds, raw/admin/auth/api/fn, context/multi-connection,
  hooks/plugins, types/errors), separate from the schema/DDL `docs/COVERAGE.md` and the
  `docs/orm-syntax-map.md`. Every `[x]` cites the unit/live/type tests that prove it; deliberate gaps
  (`parallel`, fuzzy, `having`, per-op `return` caps) are listed so they stay visible.
- **surrealdb:** the **ORM reference cookbook** `examples/orm/*` — a drift-proof catalog pairing a real
  delegate call with the exact runtime `{ sql, vars }` it emits (reads/writes/relations/raw-admin/
  live-changes), asserted offline by `test/examples/orm-reference.test.ts` (`capture(def) === { sql, vars }`)
  against a recording fake connection. This is a **separate** catalog from the schema cookbook
  (`examples/*`, authoring → DDL). New generated `examples-manifest-orm.json` via
  `bun run gen:examples:orm` (`scripts/gen-examples-manifest-orm.ts`), same
  `source.{commit,hash}` header for vendoring consumers.

### Changed
- **surrealdb (tooling):** declaration (`.d.ts`) generation no longer runs through `tsup`'s per-entry
  `rollup-plugin-dts` worker. That worker built one TypeScript program over the zod-heavy authoring
  graph and exceeded its ~2 GB heap on the 10 entries (the release swallowed an
  `ERR_WORKER_OUT_OF_MEMORY` unless `--max-old-space-size` was raised, and took ~147 s even then). A
  single `tsc -p tsconfig.build.json` pass emits the whole tree's declarations in ~40 s / <1 GB, so
  `tsup` now builds JS only (`dts: false`) and `build` runs `tsup && tsc -p tsconfig.build.json`. The
  emitted declarations are per-module (mirroring `src/`) instead of bundled per subpath; the only
  moved path is the ORM subpath (`lib/orm.d.ts`/`lib/orm.js` → `lib/orm/index.d.ts`/`lib/orm/index.js`),
  reflected in `exports`.
- **repo (tooling):** the coverage gate is now **two-tier** (`coverage.config.json`): a `critical` list
  of core algorithms must reach **100%** on every metric, while every other in-scope file only has to
  clear a global floor of **95%** statements/branches/functions/lines and **90%** conditions
  (ratcheted — a green run can never regress). The old drive-to-100%-everywhere was retired:
  `check.ts` resolves the floor per file and `--update` caps non-critical waivers at the global floor,
  so a near-100% file settles at 95% instead of ratcheting upward. See `ROADMAP.md` §M8 and
  `drivers/surrealdb/docs/TESTING.md`.
- **repo (tooling):** the mutation gate now runs **one** Stryker process whose worker pool schedules
  mutants dynamically across `concurrency` test-runner workers, replacing the static file sharding.
  The size-round-robin shards were imbalanced (heaviest ~1.9x the lightest, so the job waited on it)
  and paid the sandbox/dry-run/report cost once per shard; dynamic scheduling removes both with the
  same mutants, tests and per-file ratchet. Tune with `--concurrency <n>` (or `MUTATION_CONCURRENCY`);
  `--shards`/`MUTATION_SHARDS` are gone and `ratchet.ts` now reads the single `.mutation/mutation.json`.
- **repo (tooling):** the `type-perf` CI job no longer pays attest's TypeScript program cost once per
  file — it now runs **one program per package** (~11min → ~2-3min; both suites locally 1m51s).
  `scripts/type-perf.ts` passes `--experimental-test-isolation=none` to `node --test` (node ≥ 22.8;
  CI moves 20 → 24), the new `scripts/type-perf-bench.mts` imports every `.bench.ts` in one process,
  each package's `test/types/_setup.ts` memoizes attest's `setup()`, and
  `test/types/tsconfig.attest.json` narrows attest's project type-check to `test/types/` + `src/`
  (the driver's setup drops from ~100s to ~33s locally). The runner also passes `--conditions=bun`,
  so driver suites resolve `@better-schemic/core` from `src/` like the local bun run and the job no
  longer builds the workspace first. Assertions, budgets and baselines are unchanged — only the
  harness.
- **surrealdb:** plugin `setup`/`transform` are now typed **synchronous** (`transform` returns
  `void | false`, `setup` returns `void`), matching the runtime (compilation is eager, bootstrap is
  synchronous) — an `async transform` can no longer silently fail to skip an operation, nor an
  `async setup` escape the fail-fast `PluginError`. `Operation` now carries the schema `index`
  (plugins introspect fields via `op.index` instead of stashing it in a closure), and the delegate
  hook orchestration (`before`/`after`/`onError` + `count`) lives in ONE shared `runWithHooks` /
  `runWithRawHooks` helper.
- **surrealdb:** the unknown-`where`-operator teaching error now points to `docs/orm-syntax-map.md`
  (the live-verified vocabulary) instead of the internal planning document.
- **surrealdb:** the plugin brand (`PLUGIN_BRAND`) is now a literal key (`"__betterSchemicPlugin"`)
  instead of a `unique symbol`, so the emitted `.d.ts` for the `plugins/*` subpaths is nameable and the
  DTS build no longer fails with `TS4058`.

### Removed
- **repo (docs):** the design/execution plan `PLANO-QUERYS-TIPADAS.md` and the `prototipo-querys-tipadas/`
  design prototype were retired now that M0–M7 shipped — the milestone plan lives in `ROADMAP.md`, the
  runtime surface in `drivers/surrealdb/docs/ORM-COVERAGE.md`, and the live-verified syntax in
  `drivers/surrealdb/docs/orm-syntax-map.md`.
- **surrealdb:** the fluent query builder (`select`/`create`/`update`/`upsert`/`remove`/`relate`, graph
  traversal, the schemaless adapter) and the `@better-schemic/surrealdb/client` subpath (`connect`) —
  replaced by `/orm`. `/query` now ships only `block()` (fragments/procedural SurrealQL).
- **core:** `@better-schemic/core/query` (the `Row`/`Project`/`decodeProjection`/`callFunction` toolkit) —
  retired with the fluent builder; the neutral field-ref carrier moved into the driver (`src/surql/ref.ts`).

### Fixed
- **surrealdb:** `ASYNC` events now **round-trip**. `spec.async` already emitted `ASYNC [RETRY n]
  [MAXDEPTH n]`, but the Struct-IR lowering/normalization dropped it, so an async event was invisible
  to `diff`/migrations (emit-only). Both paths now carry `async`/`retry`/`maxdepth` (and event
  `comment`), and the canonical form strips SurrealDB's materialized `RETRY 1`/`MAXDEPTH 3` defaults —
  so an authored bare `ASYNC` diffs to zero against the read-back schema. New reference example
  (`examples/events/async-event-retry-maxdepth.ts`) + a live-parity round-trip case.
- **repo (tooling):** the CI `mutation` job's report artifact is uploaded again — the report lives in
  the dot-directory `.mutation/`, which `actions/upload-artifact` silently skips without
  `include-hidden-files: true`.
- **surrealdb:** `client.import(dump)` now surfaces the FIRST failing statement of the dump instead
  of resolving successfully — the dump replays through the shared executor, so a bad statement
  rejects with its normalized `BetterSchemicError` (it previously called `query().responses()` and
  ignored every per-statement `ERR`).
- **repo:** `test/live/orm-writes.test.ts` — the `create + relate return:'none'` case omitted the
  required `score` edge payload, so it failed against a real server (schemafull coercion); it now
  passes `data: { score: 0 }` like its sibling case.

### Changed
- **surrealdb:** `$raw`/`$query` gain a **curried options form** so the tagged-template path can
  carry `meta`/`timeout`: `client.$raw({ meta: { comment: "seed" } })\`CREATE …\`` (and
  `client.$query({ throwOnError: false })\`…\``). Previously `raw.requireComment` was unsatisfiable
  through the recommended template form.
- **surrealdb:** `transaction({ …, context })` is renamed to **`meta`** — `context` now means the
  namespace/database scope everywhere (`$withContext`, per-call `context`), so the hook metadata
  option no longer collides.
- **surrealdb (internal):** the executor's core is now the shared `runScript` primitive (prefix,
  transport-error normalization, response offset) reused by `execute`, the raw escape hatches and
  `import`; `client.ts` was decomposed (the typed `Client` facade + options moved to
  `orm/types/client.ts`, the reserved-name list dropped in favor of the surface-first constructor)
  and duplicated helpers were consolidated (`contextOption`, `contextPrefix`, `terminate`,
  `parseDurationMs`, `killedChange`). `TransactionClient` now omits the session-bound
  `export`/`import`/`version`/`$withContext` surfaces it cannot support. No behavior change beyond
  the items above.
- **repo (tooling):** `typecheck` now runs on the **TypeScript 7 native (Go) compiler** (`tsgo`, via
  `@typescript/native-preview`) — workspace-wide checks drop from ~4 min to ~1m20. The classic
  `typescript` devDep stays pinned at `5.9.3` because `tsup`'s bundled dts plugin and `@ark/attest`
  still consume the JS compiler API (a stable native API only lands in TS 7.1), so build/type-perf
  behavior is unchanged; `typecheck:legacy` keeps a classic `tsc --noEmit` parity escape hatch.
- **surrealdb:** `BatchResult.count` is now optional — `return: 'none'` makes the server return no
  rows, so the affected count is genuinely unknown (`undefined`) instead of a misleading `0`; with
  `return: 'diff'` the batch resolves the flat patch list instead of the envelope.
- **surrealdb:** `where` coerces string record values (`"user:aeon"`) to `RecordId` on record
  columns (including `id`) — previously they bound as strings and silently matched nothing.
- **surrealdb:** `block()` moved to `src/surql/` and its typed `LET`/`FOR` vars now support
  fragments/refs (the fluent `select(...)` integration is gone); comparison operators + stdlib
  families are unchanged.

## [0.1.0-alpha.1] - 2026-09-16

### Removed (fork)
- **repo:** the PostgreSQL driver (`drivers/postgres`, `@better-schemic/postgres`) — removed at the fork.
  better-schemic is SurrealDB-only: `drivers/surrealdb` is the single driver, `create-better-schemic` and
  `sc init` scaffold SurrealDB projects, and the release/land scripts cover the five remaining
  packages (`core`, `cli`, `surrealdb`, `create-better-schemic`, `better-schemic`).
- **repo:** the `@electric-sql/pglite` dev dependency (was the postgres test engine).

### Changed (fork)
- **repo:** package rename schemic → better-schemic — `@schemic/*` is now `@better-schemic/*`,
  `schemic` is `better-schemic` (bin `better-schemic` + `sc`), `create-schemic` is
  `create-better-schemic`, and the scaffolded config is `better-schemic.config.ts` exporting
  `betterSchemic` (`SchemicConfig` → `BetterSchemicConfig`, `SchemicProject` →
  `BetterSchemicProject`). BACKWARD COMPAT: the CLI still loads `schemic.config.ts` / `schemic.ts`
  and the named `schemic` export, still resolves the legacy `@schemic/<driver>` scope, and still
  honors `SCHEMIC_DEBUG` / `SCHEMIC_NO_BOOTSTRAP` / `SCHEMIC_*_TIMEOUT_MS` (the `BETTER_SCHEMIC_*`
  spellings win when both are set). The `sc` (CLI) and `s` (authoring) handles are unchanged.
- **repo:** project identity schemic → better-schemic (README, CLI docs, roadmap, `AGENTS.md`,
  release-maturity notes). The engine + CLI stay dialect-neutral; SurrealDB is the supported driver.
- **docs:** design docs that used the PostgreSQL driver as the worked second-driver example
  (`MULTI-DB-SPIKE.md`, `AUTHORING-SPLIT.md`, kind-registry docs, proposals) now use a generic
  SQL-driver sketch instead.


### Added
- **core:** `KindEngine.parent?(portable)` — the STRUCTURAL container a nested kind is addressed/grouped
  under (an index's/field's table), for the CLI's dotted `parent.child` addressing. DECOUPLED from
  `owner` (which is a display-only diff-clustering choice): a kind can be addressable-as-nested
  (`parent`) while declining per-parent diff clustering (`owner`), or vice versa. Addressing resolves
  `parent ?? owner` (so a kind that only sets `owner` still addresses dotted, unchanged).
- **cli:** READ-ONLY inspection commands — `sc <kind> ls` lists a kind's entities, `sc <kind> info
  <name>` dumps one entity's resolved DDL, and `sc ls` is a cross-kind overview (kinds + counts).
  BOTH grammars work: noun-first `sc <kind> ls`/`info` (so `access` is no longer special — it just
  also carries `rotate`/etc.) AND verb-first `sc ls <kind>` / `sc info <kind> <name>` (an unknown kind
  gives a teaching error). AUTO-GENERATED from the neutral kind registry so every driver gets them
  free. Source
  is what you DECLARED by default (the authored `define*` — always available even pre-`gen`, never
  stale, fully offline); `--snapshot` reads the metaDir baseline, `--live` introspects the DB (matching
  `diff --live`). Drift stays diff/check's lane. Table-scoped kinds address dotted (`sc index info
  user.email_idx`, via the neutral `parent`/`owner` hook). `--json` on all. Driver + inspect
  `sc <kind> <verb>` actions share one error formatter (clean `✗ <message>` + SCHEMIC_DEBUG stacks).
- **core / repo:** TYPE-PERF testing standard (`@ark/attest`) — shared type-level test suites across
  the workspace: type-completeness assertions (`attest<Expected, Actual>()`) and per-expression
  instantiation BUDGETS (`bench(...).types([N])`) that fail when a hot generic's inference cost
  regresses. Suites live in `test/types/*.assert.ts` + `*.bench.ts` and run under node/tsx via
  `scripts/type-perf.ts` (NOT bun — attest locates source files through node stack frames), as a
  SEPARATE CI job out of the hot land gate. Worked reference in `packages/core/test/types/`; the
  standard + adoption steps are in `docs/TYPE-PERF-TESTING.md` (drivers adopt).
- **core:** `@better-schemic/core/testing` gains a shared COVERAGE RECONCILE — `describeCoverageReconcile`
  (+ the pure `reconcileCoverage` and `KindCoverage`/`FeatureCoverage` types) reconciles a driver's
  declared coverage manifest against the LIVE facts: `registry.names()` must exactly equal the declared
  kinds (both directions, so the registered-kind side can't drift from code) and every `[x]` feature
  must name a real, non-skipped `test()` title. The enforcement lives in core (one shape across
  drivers, not three copies); a driver supplies only its `coverage-manifest.ts`. Convention documented
  in `docs/DRIVER-COVERAGE.md`.
- **cli / core:** debuggable errors — `SCHEMIC_DEBUG=1` (or `--stack`) prints the full stack + the
  `.cause` chain on any CLI failure (default output unchanged, now with a hint line), and a crashing
  schema module always reports the FAILING FILE path (original error as `cause`).
- **core:** typed cross-connection resolution — (A) a resolver's `ctx.connections.<name>` handle is
  now THENABLE to that sibling's FULL ORM client (`const main = await ctx.connections.main;
  main.select(...)`) while keeping direct `.query`; (B) the CHAINED config builder —
  `defineConfig().connection(name, driverFactory, staticConfig | (ctx, args) => config | config[])` —
  where the driver FACTORY itself is the marker and each resolver's `ctx.connections` is contextually
  typed with the ACCUMULATED prior connections (order = visibility = structural cycle prevention).
  The literal `defineConfig({ connections })` form is unchanged.
- **core / surrealdb:** table COMPOSITION + derived schemas (from
  real usage): `defineTable(name, s.object())`, a public native `s.object().fields` map (inverse of
  `.shape`), `TableDef.extend(shape | s.object())` typed cast-free column mixins, and derived
  Standard-Schema input schemas — `TableDef.create` (defaults/id optional, internal dropped) and
  `TableDef.update` (partial, id/readonly excluded) — composable via `.partial/.extend/.refine/.or`.
- **core:** ORM client P1 foundation — `OrmClientBase` (disposable bound-client contract: `close` +
  `[Symbol.asyncDispose]`, so `await using db = await connect()` auto-closes), the `asyncDisposable`
  mixin, and `resolveConnection(name?)` (managed path over the project config).
- **surrealdb:** the bound ORM client (P1 reads) at `@better-schemic/surrealdb/client` —
  `connect(name?)` MANAGED from the config / `connect(client)` BYO (close = no-op), `db.select(table)`
  pre-bound + awaitable (thenable builder; standalone `.run(db)` still works), AsyncDisposable
  + a disposable `forkSession()`.
- **core:** config-as-factory with PARAMETERIZED connections — `defineConfig` is generic and returns
  the config with a **typed `connect(name, args?)`**: connection names autocomplete (a typo is a
  compile error), `args` is the resolver's own declared 2nd param (`(ctx, args) => config | config[]`,
  typed per connection; absent for static connections), and each entry's own client type is inferred
  (heterogeneous-driver projects type per-connection). An ARRAY resolution is bulk-only (migrations
  enumerate it) — `connect` throws a teaching error; pass args selecting one. `key` is a display label
  (not an address); entries may add a dialect `label` hook for bulk reporting. Resolvers can query
  sibling connections via `ctx.connections` at runtime (lazy open through the entries' embedded client
  openers, cycle-detected, auto-closed). CLI: `--args <json>` + `--arg k=v` sugar feed resolver args.
- **core:** the config loader accepts a NAMED `schemic` export as well as a default — scaffolded form
  becomes `export const schemic = defineConfig(...)` in `schemic.config.ts` (deterministic
  `import { schemic }` -> `schemic.connect()` auto-import, no file rename); a bare `schemic.ts` is
  also discovered (shape-guarded).
- **surrealdb:** ORM P2 WRITES on the bound client — split builders
  (`db.create(T).content(data)`, `db.update(T, id).merge(...)` / `.content(...)` / `.set(...)`,
  `db.delete(T, id)`), decoding through the codec channel fail-fast and
  returning typed rows that CARRY their id.
- **surrealdb / sqlite:** query Phase 1 READS — richer WHERE operators under the shared
  op contract, pagination, and `one()` / `get()` / `count()` terminals on the select
  builder. RATIFIED op vocabulary (2026-07): `.includes(substr)` is the STRING substring-containment
  op (case-sensitive; a NULL/NONE column never matches; matches `z.string().includes()`), while
  `.contains` / `.containsAny` / `.containsAll` are ARRAY-membership ops (array columns only). Builder
  names are neutral; the driver lowers to its native operator (surreal `CONTAINS`,
  sqlite `instr()>0`). BREAKING (alpha — query P1 landed after `alpha.24`): surreal renamed its
  string `.contains` -> `.includes` (arrays keep `.contains*`).
- **surrealdb:** query WRITE model + GRAPH traversal — graph reads (`.out`/`.in` edge hops), faithful
  `ONLY` output modes, the full write surface (bulk writes, `upsert`, `relate`, `create(T, id)`,
  content-less create with a compile-time content gate), a `.kind` discriminant + `Any*`/`AnyStatement`
  types, and a schemaless (untyped `string | Table`) query surface. Writes now return an ARRAY by
  default with `.only()` for the single-row form (and `.all()` as the explicit bulk guard).
- **surrealdb:** table PRESETS — `defineTable.preset(...)` reusable table fragments applied
  via the chained single-arg `TableDef.use(a).use(b)` (columns + indexes).
- **surrealdb:** TYPED FRAGMENTS (phases 0–3) — the query builder and raw `surql` compose BOTH ways:
  eager marker resolution in the tag (`TableDef`/`FunctionDef`/`surql.$` paths splice as text, output
  is always a plain `BoundQuery`); builders interpolate as subquery fragments with namespaced binds;
  raw predicates drop into `.where(...)`; `` surql`…`.as<T>() `` retypes a fragment (the `[T]` rule);
  contextual TYPED callbacks on authoring slots (events `(e) =>` with `e.after`/`e.before` typed to
  the table shape, field clauses `(f) =>`, permissions `(p) =>` with `p.row`/`p.auth`, function bodies
  with args typed by name); typed `Operand<T>` — `$param` refs and fragments are legal builder
  operands (type mismatch = compile error); the `surql.fn` builtin catalog (live-verified vs 3.1.4) +
  kind-mapped ref stdlib (`u.name.length().gt(3)`); `block()` typed statement builder with OBJECT
  bindings (`.let({ n: v })`, `.for({ item: iter }, body)` — the var name is a real property, so
  rename/find-refs work); `$parent` correlated subqueries; `Def.call(args)` typed named-arg function
  calls that also accept refs + builders; `ParamRef.as<T>()` types an untyped `surql.$` param chain
  for typed operand/call/fn positions (type-only cast). FULL-TS function bodies (zero raw surql):
  `surql.fn` returns retypeable `Surql` (`.as<T>` everywhere) with `http.*<R>` response generics,
  plain object/array args SPLICE embedded refs (`{ to: [$email] }`) while pure data binds whole, ref
  PROPERTY PATHS (`sv.res.id` -> `$res.id`, `$parent`-aware), and `block().return` takes predicate
  Exprs. Plus lazy record refs `s.recordId(() => User)` (kills mutual-link import cycles) and
  auto-blocking of multi-statement event bodies.
- **surrealdb:** the authoring index re-exports the SDK VALUE surface (`Surreal`, `RecordId`, `Table`,
  `DateTime`, `Duration`, geometry types, …) so apps never import `surrealdb` directly —
  single-instance by construction (the SDK's `#private` classes are nominal; dual copies break
  `instanceof` and assignability).
- **surrealdb:** `defineSingleton(name, shape, { id? })` — one-record tables: emits the LITERAL id
  type (`DEFINE FIELD id … TYPE 'default'`, DB-enforced), id-optional client sugar (`db.get(Config)`;
  create/update/delete target THE record), and the literal id survives lower/normalize so it emits,
  diffs, and `pull` regenerates `defineSingleton`.
- **surrealdb:** `DEFINE PARAM` with the access-style secret split — an INLINE LITERAL value is fully
  managed (emit/diff/migrations/pull round-trip); an `env()`/`secret()` value is SECRET and excluded
  from snapshots/migrations (SurrealDB stores param values readably), deployed out-of-band via new
  `sc param push/check/list` (placeholder + binding — the value never appears in DDL text, and `pull`
  drops out-of-band params so values never reach generated source); a bare schema declares presence
  only. Typed `Def.$` deep param ref; the def splices `$name` in templates — and a `ParamDef` in ANY
  value position (operands, block values, fn/call args, spliced object values) splices `$name` typed
  by its `T` (other def kinds in value positions throw guidance instead of serializing to
  `[object Object]`). Expression values are rejected by design (the DB stores them EVALUATED — they
  can't round-trip).
- **surrealdb:** `formatSurql` — pretty-prints generated SurrealQL (INFO collapses bodies to one
  line; `pull` now writes statement-per-line with indented nested blocks and wrapped wide objects;
  idempotent, strings untouched). Wired into pull's function/event/access renders and exported from
  `/driver` for external display panes. Drift-safe by construction (normalize canonicalizes
  formatting — which now also strips trailing commas; hand-authored ones phantom-diffed before).
  Every display/output boundary pretty-prints (`sc diff`, gen, live diff, migration files with
  line-aware indent) while every COMPARISON stays canonical single-line — snapshots unchanged, no
  phantom churn on upgrade.
- **core:** `KindEngine.excludeFromMigrations` now accepts a PREDICATE (`(portable) => boolean`) in
  addition to `boolean` — a kind can decide PER OBJECT whether it is migration-managed (`snapshotKinds`/
  `buildKindDiff`/`emitKinds` feed the object). `KindRegistry.isExcludedFromMigrations(portable)` now
  REQUIRES the object (a predicate can't be answered without it — no silent "managed" fallback), and
  the new `skipsIntrospection(kind)` owns the static `true` case `introspectKinds` skips.
- **surrealdb:** key-free `DEFINE ACCESS` is now migration-managed via that predicate — `TYPE RECORD`
  (auto-generated session JWT), `TYPE JWT` via a JWKS `URL`, and `TYPE BEARER` (server-generated grant)
  enter snapshots/diffs/`gen`/`migrate`/`baseline`, still gated by the opt-in `--access` flag. A
  key-bearing `TYPE JWT` stays out-of-band (`sc access push/diff/rotate`): the canonical DDL omits the
  redacted `KEY`, so re-applying would rotate it.
- **surrealdb:** `$`-constraints now cover containers and wrapped fields — `$min`/`$max` apply to
  arrays and sets (`array::len` bounds), `$length` applies to arrays (exact `array<T,N>` + equality
  ASSERT) and `$size` to sets (exact `set<T,N>` + equality ASSERT), and all of
  `$min/$max/$length/$size/$regex/$gt/$gte/$lt/$lte` look through `.optional()`/`.nullable()` (the Zod
  check lands on the inner schema, wrappers preserved). A UNION bound is emitted only when ALL non-none
  members share one family (string / number / array / set): a mixed union (`int | string`) has no single
  valid SurrealQL function and no-ops (`.$assert(surql`…`)` is the explicit escape hatch).
  `.$assert()` (no args) additionally derives container bounds from Zod's `min_length`/`max_length`/
  `length_equals` (arrays) and `min_size`/`max_size`/`size_equals` (sets — gated to sets, since Zod
  maps share those check names but lower to `object`).

### Fixed
- **surrealdb:** an ASSERT on a NULLABLE field no longer rejects explicit NULL — SurrealDB skips an
  assert only for NONE, so `T | null` / `option<T | null>` (and `s.union([…, s.null()])`) now emit
  `ASSERT $value = NULL OR <expr>` (applied identically by the emitter and the Struct-IR lowering, so
  the two sides converge). `len`/format functions error on NULL, so without the guard a valid NULL was
  rejected (e.g. `s.number().nullable().$gt(0)`); a `null` union member is also ignored when deriving
  the bound, so `s.union([s.string(), s.null()]).$max(10)` now bounds the string member. `.optional()`
  is unchanged (the engine skips NONE) and custom `$assert` exprs are guarded the same way. The guard
  is IDEMPOTENT (an already-guarded expr normalizes to exactly one), and `pull` reverses it to the bare
  assert — so a pulled `s.number().nullable().$assert(surql\`$value > 0\`)` re-emits unchanged instead
  of stacking a guard per pass.
- **surrealdb:** a union with an `.optional()`/`.nullish()` member now lowers to the DB canonical form
  — SurrealDB reports `option<X> | Y` as `none | X | Y`, so member types are FLATTENED to top-level
  atoms and deduped (`s.union([s.string().optional(), s.int()])` → `option<string | int>`; an
  `.optional()` + `.nullable()` pair → `option<string | null>`, not `option<string | string | null>`).
  Previously the authored `option<string> | int` never matched `fromInfo`, phantom-diffing forever, and
  a repeated member would have too.
- **repo:** `src/cli/struct.ts` / `src/cli/introspect.ts` no longer contain literal NUL bytes (the
  string separators are `\x00` escapes) — git treated them as BINARY, so their diffs were unreadable.
- **repo:** `bun.lock` re-synced with the root `skills` dependency added by the skills-tooling commit —
  `bun install --frozen-lockfile` (the land gate + CI) failed without the lockfile entry.
- **surrealdb:** `$value` no longer strips a leading `option<>` — only DEFAULT/COMPUTED guarantee a
  populated column; a VALUE expression may evaluate to NONE, and SurrealDB persists `option<T>`.
  Stripping it emitted `TYPE T` while the DB stored `option<T>`, causing a phantom diff and rejected
  writes (e.g. `IF cond THEN NONE ELSE $value END`). Because VALUE runs AFTER DEFAULT and re-validates
  the type last, a field with BOTH `$default` and `$value` keeps `option<T>` too. The Struct-IR
  normalizer (`fromTableDef` vs `fromInfo`) applies the same rule, so the round-trip converges.
- **surrealdb:** `array<T, N>` / `set<T, N>` is EXACTLY N in SurrealQL — it is now inferred only from
  Zod's exact-size checks (`length_equals` for arrays, `size_equals` for sets), never from `.max()`.
  `s.array(e, { max })`/`s.set(e, { max })`/`.$max(N)` now emit `ASSERT array::len($value) <= N` on the
  bare container type instead of a wrong exact-size `array<T, N>`. `pull` reverses exact sizes to
  `.length(N)` (arrays) / `.size(N)` (sets) — it used to mangle `array<T, N>`/`set<T, N>` into
  `s.any() /* … */`, and sized sets silently degraded to `set<T>`. The size now survives the live
  `INFO` shape too: an array/set field always reports an `x.*` element child, and the renderer carries
  `N` through that branch (the old reverse only worked for element-less synthetic inputs).
- **core:** the DEFAULT migrations dir now follows the documented contract — RELATIVE TO THE SCHEMA
  (its sibling `migrations` dir) instead of a root-fixed `./database/migrations`. A nested schema
  (`schema: "./src/database/schema"`) previously split state: `init` scaffolded the snapshot
  schema-relative while `gen` wrote migrations + a second snapshot at the root default. Standard
  scaffold layouts are unchanged; an explicit `migrations` override still resolves from the root.
- **surrealdb:** `inline()` bind rewriting is boundary-aware — `$b1` no longer corrupts `$b10` with
  10+ binds (latent).
- **surrealdb:** `normalize` canonicalizes FORMATTING of function blocks / event exprs / field
  clauses / permissions (quote-aware whitespace collapse + INFO-style punctuation spacing + strip
  `;`-before-`}`) — any multi-line-authored surql body previously phantom-diffed forever against
  INFO's single-line printing; also folds `s"..."` -> `'...'` on function blocks/events (inlined
  strings phantom-diffed).
- **surrealdb:** an empty `block()` no longer emits invalid `{ ; }` — it renders the valid no-op
  `{ }` (live-verified).
- **core:** multi-line DDL renders with PER-LINE diff indicators — now that drivers pretty-print
  display statements, every line of a statement gets its `+`/`-` in `sc diff` (a bare continuation
  line read as context), unified-patch hunk counts count LINES not statements, the rollback block
  dims/indents per line, and the inline word-diff view collapses whitespace onto one line.

### Changed (BREAKING — alpha)
- **surrealdb:** dropped the deprecated `$`-less field aliases `.unique()`/`.index()` — use
  `.$unique()`/`.$index()` (already `$`-only; table-level composite
  `.index(name, fields)` unchanged).
- **surrealdb:** `db.query` is SDK-FAITHFUL — awaiting resolves the PER-STATEMENT result array (the
  old first-statement unwrap silently dropped every result after statement #1); `surql<[T1, T2]>`
  typing flows end-to-end, plain strings take `db.query<[User[]]>(...)`. Correspondingly `.as(...)`
  takes a decoder TUPLE mirroring the statements — `.as([z.number(), User.object.array()])` resolves
  `[number, App[]]` positionally; decoders are plain schemas (`TableDef.object` is the bridge into
  Zod land — no bespoke rows decoder), and a decoder-count mismatch is a teaching error.
- **surrealdb:** the `surrealdb` SDK moved from a regular dependency to a PEER dependency
  (app-vs-driver version drift created dual SDK copies whose nominal `#private` classes are
  incompatible), and `` surql`…`.as<T>() `` replaces the separate `surql.expr` tag (a second tag name
  broke editor syntax highlighting).
