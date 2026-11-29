# Size baseline (reproducible)

Generated 2026-11-29T17:04:12.738Z with Bun 1.4.6 / esbuild 0.28.2.
Re-run: `bun scripts/size-matrix.ts`. Every row is a one-line bundler entry importing one export.

## Published package

npm pack: **940.0 KiB** tarball, **3658.0 KiB** unpacked, 457 files.
By extension: .ts 2711.3 KiB · .js 898.5 KiB · .md 40.8 KiB · .json 6.3 KiB · other 1.0 KiB.

## Per-export matrix

| Export | Subpath | esbuild incl (min / gzip / br) | esbuild ext (min / gzip / br) | Bun incl gzip | Bun ext gzip |
| --- | --- | ---: | ---: | ---: | ---: |
| AccessDef | . | 567.5 KiB / 127.3 KiB / 105.2 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| AnalyzerDef | . | 567.5 KiB / 127.3 KiB / 105.2 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| BearerAccessDef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| BoundQuery | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| CallQuery | . | 567.5 KiB / 127.3 KiB / 105.0 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| DatabaseAccessDef | . | 567.5 KiB / 127.3 KiB / 105.0 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.3 KiB | 12.4 KiB |
| DateTime | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| Duration | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| Decimal | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| defineAccess | . | 567.6 KiB / 127.3 KiB / 105.2 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.5 KiB | 12.5 KiB |
| defineSingleton | . | 567.9 KiB / 127.4 KiB / 105.3 KiB | 42.6 KiB / 12.6 KiB / 11.3 KiB | 68.2 KiB | 12.2 KiB |
| defineView | . | 567.7 KiB / 127.4 KiB / 105.1 KiB | 42.4 KiB / 12.6 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| defineParam | . | 568.3 KiB / 127.5 KiB / 105.2 KiB | 43.1 KiB / 12.7 KiB / 11.4 KiB | 68.3 KiB | 12.3 KiB |
| defineEvent | . | 567.8 KiB / 127.4 KiB / 105.2 KiB | 42.5 KiB / 12.6 KiB / 11.3 KiB | 68.1 KiB | 12.2 KiB |
| defineSequence | . | 568.4 KiB / 127.5 KiB / 105.4 KiB | 43.1 KiB / 12.8 KiB / 11.4 KiB | 68.3 KiB | 12.3 KiB |
| defineAnalyzer | . | 567.6 KiB / 127.3 KiB / 105.2 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| defineSeed | . | 0.0 KiB / 0.1 KiB / 0.0 KiB | 0.1 KiB / 0.1 KiB / 0.1 KiB | 0.1 KiB | 0.1 KiB |
| defineFunction | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| EventDef | . | 567.7 KiB / 127.4 KiB / 105.1 KiB | 42.4 KiB / 12.6 KiB / 11.3 KiB | 68.1 KiB | 12.1 KiB |
| env | . | 0.1 KiB / 0.1 KiB / 0.1 KiB | 0.1 KiB / 0.1 KiB / 0.1 KiB | 0.1 KiB | 0.1 KiB |
| FunctionDef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| formatForAssert | . | 567.7 KiB / 127.4 KiB / 105.1 KiB | 42.4 KiB / 12.5 KiB / 11.3 KiB | 68.1 KiB | 12.1 KiB |
| Geometry | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| isSecretRef | . | 0.2 KiB / 0.1 KiB / 0.1 KiB | 0.2 KiB / 0.2 KiB / 0.1 KiB | 0.1 KiB | 0.2 KiB |
| isParamRef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| isRange | . | 567.6 KiB / 127.3 KiB / 105.0 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| JwtAccessDef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| NamespaceAccessDef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.3 KiB | 12.3 KiB |
| objectFieldsRegistry | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| ParamDef | . | 568.0 KiB / 127.4 KiB / 105.3 KiB | 42.7 KiB / 12.6 KiB / 11.3 KiB | 68.2 KiB | 12.2 KiB |
| ParamRef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| RecordId | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| RecordIdRange | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| relation | . | 569.8 KiB / 127.9 KiB / 105.7 KiB | 44.5 KiB / 13.0 KiB / 11.7 KiB | 68.6 KiB | 12.6 KiB |
| RelationDef | . | 569.7 KiB / 127.9 KiB / 105.6 KiB | 44.4 KiB / 13.0 KiB / 11.7 KiB | 68.6 KiB | 12.6 KiB |
| range | . | 568.1 KiB / 127.5 KiB / 105.3 KiB | 42.8 KiB / 12.7 KiB / 11.4 KiB | 68.3 KiB | 12.3 KiB |
| RecordAccessDef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.2 KiB | 12.2 KiB |
| Range | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| RecordIdField | . | 567.5 KiB / 127.3 KiB / 105.2 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| Surreal | . | 701.5 KiB / 165.4 KiB / 137.2 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 106.1 KiB | 15.8 KiB |
| StringRecordId | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| selectQuery | . | 81.9 KiB / 23.8 KiB / 20.7 KiB | 0.3 KiB / 0.2 KiB / 0.2 KiB | 23.4 KiB | 0.2 KiB |
| surqlWith | . | 81.8 KiB / 23.7 KiB / 20.7 KiB | 0.2 KiB / 0.2 KiB / 0.1 KiB | 23.3 KiB | 0.2 KiB |
| secret | . | 0.1 KiB / 0.1 KiB / 0.1 KiB | 0.1 KiB / 0.1 KiB / 0.1 KiB | 0.1 KiB | 0.1 KiB |
| surql | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| s | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| SequenceDef | . | 568.4 KiB / 127.5 KiB / 105.3 KiB | 43.1 KiB / 12.7 KiB / 11.4 KiB | 68.3 KiB | 12.3 KiB |
| Surql | . | 577.4 KiB / 130.4 KiB / 107.9 KiB | 52.1 KiB / 15.6 KiB / 14.0 KiB | 71.2 KiB | 15.2 KiB |
| SystemView | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.1 KiB | 12.1 KiB |
| SField | . | 567.5 KiB / 127.3 KiB / 105.0 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| surrealTypeRegistry | . | 567.5 KiB / 127.3 KiB / 105.2 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| Table | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| table | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| TypedBoundQuery | . | 81.8 KiB / 23.7 KiB / 20.7 KiB | 0.2 KiB / 0.2 KiB / 0.1 KiB | 23.3 KiB | 0.2 KiB |
| TableDef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.0 KiB | 12.1 KiB |
| Uuid | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 53.9 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| UnscopedAccessDef | . | 567.5 KiB / 127.3 KiB / 105.1 KiB | 42.3 KiB / 12.5 KiB / 11.2 KiB | 68.5 KiB | 12.5 KiB |

## Realistic consumers

| Fixture | incl gzip | ext gzip | cold import (median of 20) |
| --- | ---: | ---: | ---: |
| schema-only | 127.3 KiB | 12.5 KiB | 180 ms |
| orm-full | 201.8 KiB | 87.0 KiB | 162 ms |
| orm+plugins | 202.8 KiB | 88.0 KiB | 200 ms |
| connection | 242.1 KiB | 89.1 KiB | 21 ms |
| config | 2.2 KiB | 2.2 KiB | 21 ms |
| cli | 230.7 KiB | 70.0 KiB | 277 ms |

## Metafile — why the light exports are not light

### published lib (pre-bundled)

#### s

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/chunk-963xgz1s.js | 43224 |
| packages/better-schemic/lib/index.js | 23 |
| packages/better-schemic/probe.ts | 20 |

#### table

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/chunk-963xgz1s.js | 43224 |
| packages/better-schemic/lib/index.js | 23 |
| packages/better-schemic/probe.ts | 20 |

#### surql

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/chunk-963xgz1s.js | 46046 |
| packages/better-schemic/lib/chunk-cvsxxbcx.js | 7748 |
| packages/better-schemic/lib/chunk-snp6gvcv.js | 1370 |
| packages/better-schemic/lib/index.js | 23 |
| packages/better-schemic/probe.ts | 21 |

#### defineFunction

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/chunk-963xgz1s.js | 43224 |
| packages/better-schemic/lib/index.js | 23 |
| packages/better-schemic/probe.ts | 20 |

### source (granular modules)

#### s

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/src/surreal/pure.ts | 42986 |
| packages/better-schemic/src/surreal/fn.ts | 7300 |
| packages/better-schemic/src/surreal/checks.ts | 2390 |
| packages/better-schemic/src/surreal/index.ts | 1369 |
| packages/better-schemic/src/surreal/ident.ts | 617 |
| packages/better-schemic/src/surreal/surql/render.ts | 365 |
| packages/better-schemic/src/surreal/frag.ts | 82 |
| packages/better-schemic/src/surreal/fn-name.ts | 64 |
| packages/better-schemic/probe.ts | 21 |

#### table

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/src/surreal/pure.ts | 42986 |
| packages/better-schemic/src/surreal/fn.ts | 7300 |
| packages/better-schemic/src/surreal/checks.ts | 2390 |
| packages/better-schemic/src/surreal/index.ts | 1369 |
| packages/better-schemic/src/surreal/ident.ts | 617 |
| packages/better-schemic/src/surreal/surql/render.ts | 365 |
| packages/better-schemic/src/surreal/frag.ts | 82 |
| packages/better-schemic/src/surreal/fn-name.ts | 64 |
| packages/better-schemic/probe.ts | 21 |

#### surql

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/src/surreal/pure.ts | 42980 |
| packages/better-schemic/src/surreal/fn.ts | 7300 |
| packages/better-schemic/src/surreal/checks.ts | 2387 |
| packages/better-schemic/src/surreal/index.ts | 1370 |
| packages/better-schemic/src/surreal/ident.ts | 617 |
| packages/better-schemic/src/surreal/surql/render.ts | 365 |
| packages/better-schemic/src/surreal/frag.ts | 82 |
| packages/better-schemic/src/surreal/fn-name.ts | 64 |
| packages/better-schemic/probe.ts | 21 |

#### defineFunction

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/src/surreal/pure.ts | 42986 |
| packages/better-schemic/src/surreal/fn.ts | 7300 |
| packages/better-schemic/src/surreal/checks.ts | 2390 |
| packages/better-schemic/src/surreal/index.ts | 1369 |
| packages/better-schemic/src/surreal/ident.ts | 617 |
| packages/better-schemic/src/surreal/surql/render.ts | 365 |
| packages/better-schemic/src/surreal/frag.ts | 82 |
| packages/better-schemic/src/surreal/fn-name.ts | 64 |
| packages/better-schemic/probe.ts | 21 |

