# Skill search — bundle size (Phase 0.3)

User asked to search for bundle-size skills, read them fully, install only applicable ones and
record the result in `skills-lock.json`.

## Command / sources searched

- `npx skills find --help` — `find` is an interactive TUI; used the GitHub API and raw SKILL.md
  reads instead (read-only, no scripts executed).
- `npx skills add callstackincubator/agent-skills -l` → 10 skills; only
  `react-native-best-practices` has `bundle-*` references.
- GitHub API search: `bundle-size-optimization skill in:name` → `JSerFeng/rspack-bundle-size-optimization-skills`.
- Web search surfaced `elastic/kibana` `optimize-bundle-size` and `IvanTorresEdge/bundle-optimization`.

## Read in full

| Skill | Source | Applies? | Reason |
|---|---|---|---|
| `optimize-bundle-size` | `elastic/kibana` (.agents/skills) | **No** | Workflow is Kibana-specific (`rspack-optimizer/limits.yml`, `scripts/build_kibana_platform_plugins`, page-load chunks). The reusable idea (baseline → profile stats → top modules → lazy boundaries → re-measure) is already our Fase 1/2 procedure. |
| `bundle-tree-shaking` | `callstackincubator/agent-skills` (RN best practices) | **Partially** | Metro/Expo config is irrelevant; the requirements (ESM, `sideEffects` declaration, verify unused symbols are absent from the bundle) apply and are copied into our local skill. |
| `bundle-barrel-exports` | same | **Partially** | RN-specific tooling; the pattern (barrels keep the public API, internal code imports directly; verify with a bundle check) applies to our `export *` chains. |
| `bundle-library-size` | same | **Partially** | Bundlephobia/pkg-size are useful as an external cross-check; we reproduce the numbers locally with esbuild + gzip/brotli because our build is Bun-based. |
| `rspack-bundle-optimization` | `JSerFeng/rspack-bundle-size-optimization-skills` | **No** | Requires a running Rspack build, Chrome coverage recording and its own `.cjs` scripts. Not applicable to a library built with `Bun.build`. |
| `bundle-optimization` | `IvanTorresEdge/bundle-optimization` (via skill gallery) | **No** | Generic route-based splitting/React app advice, 0 stars, no library/AOT guidance. |

## Outcome

None installed: installing them would add RN/Rspack tooling and instructions that cannot run in this
repo. Created a project-local `bundle-size-library` skill (`.agents/skills/bundle-size-library/SKILL.md`)
that encodes the procedure actually used here — one-line export bundles, deps-included vs
deps-external modes, metafile import-chain diagnosis, pure/sideEffects annotations, and tree-shake
assertions — and registered it in `skills-lock.json`.
