---
name: bundle-size-library
description: Measure and reduce the published size of an ESM library built with Bun.build (or esbuild), including one-line export bundles, deps-included vs deps-external modes, metafile import-chain diagnosis, sideEffects/purity annotations and tree-shake assertions. Use when auditing bundle size of a library rather than an application.
---

# Bundle size — library (Bun / esbuild)

## Rules

1. **Measure before and after.** Report two numbers for every export:
   *deps included* (comparable to Bundlephobia) and *lib only* (deps external).
2. One technique per change; discard anything <1% size with the number recorded.
3. Never weaken a test to make a bundle smaller. Prove behavior with tests over the *bundled*
   artifact and over the packed tarball, not only over source.
4. A library's `sideEffects` field must list real side-effect files. Never set `false` blindly:
   a single registration module can keep the whole barrel alive.

## Procedure

### 1. Baseline matrix

For each public export of each subpath, generate a one-line entry:

```ts
import { X } from "better-schemic/<subpath>";
console.log(X);
```

Bundle with both esbuild and `Bun.build`, minified, in two modes:
* `packages: "external"` (lib-only) and `packages: "bundle"` (deps included).
Record min / gzip / brotli using `Bun.gzipSync`/`Bun.brotliCompressSync` (or `zlib`).
Also record `npm pack` tarball + unpacked size, file count, and median cold import over 20 runs.

### 2. Diagnose with the metafile

Ask esbuild for `metafile: true`. For each unexpectedly large export:

1. List the inputs reachable from that entry and their byte contribution.
2. Walk the import chain back to the entry and name the *first* barrel (`export *`) or top-level
   side effect that made the module reachable.
3. Tag each cause as: barrel, top-level registration, tooling import reachable from runtime,
   dependency root import (vs subpath), or duplicated chunk from `splitting: false`.

### 3. Fix in order of measured impact

1. Top-level registries → explicit/lazy registration at point of use; mark pure factory calls with
   `/*#__PURE__*/` **only after** proving purity with tests.
2. Internal imports → point directly at the module; keep the barrel only as the public API.
3. Tooling (DDL/diff/CLI/config) → move to its own subpath or load via dynamic `import()`.
4. Dependencies → prefer subpath imports (e.g. `zod/v4/core`), avoid locale/full-schema imports in
   the hot path; never introduce a second copy of a dependency needed for `instanceof`.
5. Build → prefer ESM target ≥ ES2022, correct `exports` conditions, splitting for the *published*
   files when consumers need granular tree-shaking. Only exclude sourcemaps from the published
   tarball if stack traces are not part of the product contract.

### 4. Lock it in

* A test that bundles every export and asserts forbidden strings/modules are absent
  ("treeshake tests").
* A size budget file per export in CI.
* Re-run the consumer fixture (`npm pack` → install in a clean dir → import) after each change.

## Cross-checks (not authoritative)

`bundlephobia.com/package/<name>`, `pkg-size.dev`, `npx bundle-phobia-cli`. They bundle with
webpack and a generic target; always reproduce locally before trusting their numbers.
