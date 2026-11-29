/* eslint-disable write-good-comments/write-good-comments, @typescript-eslint/consistent-type-imports, @typescript-eslint/no-unused-vars -- Type-only descriptors mirror the runtime search surface. */
/** Types for `delegate.search()` — typed rank sources, fusion and decoded result rows. */
import type { App } from "../../pure"

import type { CallContext } from "./context"
import type { SchemaInput } from "./schema"
import type { ReadResult, ResultOf, SelectArg } from "./select"

/** One rank list: full-text (BM25), vector ANN, or a custom `fn::*` scorer. */
export type SearchSource<TD extends import("./schema").AnyTableDef> =
  | {
      /** `ef` in `<|k,ef|>` — search effort. Default `40`. */
      readonly ef?: number
      readonly field: keyof App<TD> & string
      /** `k` in `<|k,ef|>` — number of nearest neighbours. */
      readonly k?: number
      readonly kind: "ann"
    }
  | {
      readonly field: keyof App<TD> & string
      /** A defined function or built-in name (e.g. `jw` → `fn::jw`). */
      readonly fn: string
      readonly kind: "fuzzy"
      readonly limit?: number
      /** Minimum score. Default `0.7`. */
      readonly min?: number
    }
  | {
      readonly field: keyof App<TD> & string
      readonly kind: "bm25"
      readonly limit?: number
      /** The `@n@` predicate reference (0–9) the score reads. Default `1`. */
      readonly ref?: number
    }

/** How the rank lists are fused into one ranking. */
export type SearchFuse =
  | { readonly k?: number; readonly method: "rrf" }
  | {
      readonly method: "linear"
      readonly norm: "minmax" | "zscore"
      /** ONE weight per source, in source order. */
      readonly weights: readonly number[]
    }

/** Args of `delegate.search()`. */
export type SearchArgs<TD extends import("./schema").AnyTableDef, S = SchemaInput> = {
  readonly context?: CallContext
  /** Query vector — required when at least one `ann` source is present. */
  readonly embedding?: readonly number[]
  readonly fuse: SearchFuse
  /** Max fused rows (clamped to `1..100`; default 20). */
  readonly limit?: number
  readonly meta?: Record<string, unknown>
  /** The text query — bound as a value, never spliced into the SQL. */
  readonly query: string
  readonly select?: SelectArg<TD>
  /** Named rank lists. The key becomes the `<name>_score` output field. */
  readonly sources: Readonly<Record<string, SearchSource<TD>>>
}

/** What a hybrid search resolves to: the projected row plus every score it fused. */
export type SearchResult<
  TD extends import("./schema").AnyTableDef,
  A extends SearchArgs<TD, never>,
> = ReadResult<
  readonly (ResultOf<TD, A> & {
    readonly linear_score?: number
    readonly rrf_score?: number
  } & {
    readonly [K in keyof A["sources"] & string as `${K}_score`]: number
  })[],
  A
>
