# Size baseline (reproducible)

Generated 2026-11-29T16:45:07.129Z with Bun 1.4.6 / esbuild 0.28.2.
Re-run: `bun scripts/size-matrix.ts`. Every row is a one-line bundler entry importing one export.

## Published package

npm pack: **940.0 KiB** tarball, **3657.9 KiB** unpacked, 457 files.
By extension: .ts 2711.3 KiB · .js 898.5 KiB · .md 40.8 KiB · .json 6.3 KiB · other 1.0 KiB.

## Per-export matrix

| Export | Subpath | esbuild incl (min / gzip / br) | esbuild ext (min / gzip / br) | Bun incl gzip | Bun ext gzip |
| --- | --- | ---: | ---: | ---: | ---: |
| AccessDef | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.7 KiB | 15.8 KiB |
| AnalyzerDef | . | 579.0 KiB / 130.8 KiB / 108.1 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| BearerAccessDef | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.7 KiB | 15.8 KiB |
| BoundQuery | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| CallQuery | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.7 KiB | 15.8 KiB |
| DatabaseAccessDef | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.9 KiB | 16.1 KiB |
| DateTime | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| Duration | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| Decimal | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| defineAccess | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 72.1 KiB | 16.2 KiB |
| defineSingleton | . | 579.3 KiB / 130.9 KiB / 108.3 KiB | 54.4 KiB / 16.3 KiB / 14.5 KiB | 71.7 KiB | 15.9 KiB |
| defineView | . | 579.1 KiB / 130.9 KiB / 108.2 KiB | 54.2 KiB / 16.2 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| defineParam | . | 579.3 KiB / 130.9 KiB / 108.3 KiB | 54.4 KiB / 16.3 KiB / 14.5 KiB | 71.8 KiB | 15.9 KiB |
| defineEvent | . | 579.2 KiB / 130.9 KiB / 108.2 KiB | 54.3 KiB / 16.3 KiB / 14.5 KiB | 71.7 KiB | 15.9 KiB |
| defineSequence | . | 579.8 KiB / 131.0 KiB / 108.4 KiB | 54.9 KiB / 16.4 KiB / 14.6 KiB | 71.9 KiB | 16.0 KiB |
| defineAnalyzer | . | 579.0 KiB / 130.8 KiB / 108.1 KiB | 54.0 KiB / 16.2 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| defineSeed | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| defineFunction | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| EventDef | . | 579.1 KiB / 130.9 KiB / 108.3 KiB | 54.2 KiB / 16.2 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| env | . | 579.0 KiB / 130.8 KiB / 108.1 KiB | 54.0 KiB / 16.2 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| FunctionDef | . | 579.0 KiB / 130.8 KiB / 108.1 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| formatForAssert | . | 579.1 KiB / 130.8 KiB / 108.3 KiB | 54.1 KiB / 16.2 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| Geometry | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| isSecretRef | . | 579.1 KiB / 130.9 KiB / 108.2 KiB | 54.2 KiB / 16.3 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| isParamRef | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.5 KiB | 71.6 KiB | 15.8 KiB |
| isRange | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| JwtAccessDef | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| NamespaceAccessDef | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.9 KiB | 16.0 KiB |
| objectFieldsRegistry | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| ParamDef | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.5 KiB | 71.6 KiB | 15.8 KiB |
| ParamRef | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| RecordId | . | 579.0 KiB / 130.8 KiB / 108.0 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| RecordIdRange | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| relation | . | 581.2 KiB / 131.4 KiB / 108.8 KiB | 56.2 KiB / 16.7 KiB / 14.9 KiB | 72.3 KiB | 16.4 KiB |
| RelationDef | . | 581.1 KiB / 131.4 KiB / 108.7 KiB | 56.2 KiB / 16.7 KiB / 14.9 KiB | 72.3 KiB | 16.3 KiB |
| range | . | 579.5 KiB / 131.0 KiB / 108.5 KiB | 54.6 KiB / 16.4 KiB / 14.6 KiB | 71.9 KiB | 16.0 KiB |
| RecordAccessDef | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.8 KiB | 15.9 KiB |
| Range | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.7 KiB | 15.8 KiB |
| RecordIdField | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| Surreal | . | 701.5 KiB / 165.4 KiB / 137.0 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 106.1 KiB | 15.8 KiB |
| StringRecordId | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| selectQuery | . | 579.2 KiB / 130.9 KiB / 108.3 KiB | 54.2 KiB / 16.3 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| surqlWith | . | 579.1 KiB / 130.8 KiB / 108.3 KiB | 54.1 KiB / 16.2 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| secret | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.7 KiB | 15.8 KiB |
| surql | . | 579.0 KiB / 130.8 KiB / 108.4 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| s | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| SequenceDef | . | 579.8 KiB / 131.0 KiB / 108.4 KiB | 54.9 KiB / 16.4 KiB / 14.6 KiB | 71.9 KiB | 16.0 KiB |
| Surql | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| SystemView | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| SField | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| surrealTypeRegistry | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| Table | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| table | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| TypedBoundQuery | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.1 KiB / 16.2 KiB / 14.5 KiB | 71.7 KiB | 15.8 KiB |
| TableDef | . | 579.0 KiB / 130.8 KiB / 108.2 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| Uuid | . | 579.0 KiB / 130.8 KiB / 108.1 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 71.6 KiB | 15.8 KiB |
| UnscopedAccessDef | . | 579.0 KiB / 130.8 KiB / 108.3 KiB | 54.0 KiB / 16.2 KiB / 14.4 KiB | 72.1 KiB | 16.2 KiB |

## Realistic consumers

| Fixture | incl gzip | ext gzip | cold import (median of 20) |
| --- | ---: | ---: | ---: |
| schema-only | 130.8 KiB | 16.2 KiB | 67 ms |
| orm-full | 201.9 KiB | 87.0 KiB | 73 ms |
| orm+plugins | 202.8 KiB | 88.1 KiB | 75 ms |
| connection | 242.2 KiB | 89.2 KiB | 8 ms |
| config | 2.2 KiB | 2.2 KiB | 7 ms |
| cli | 230.7 KiB | 70.0 KiB | 99 ms |

## Metafile — why the light exports are not light

### published lib (pre-bundled)

#### s

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/chunk-963xgz1s.js | 46061 |
| packages/better-schemic/lib/chunk-cvsxxbcx.js | 7748 |
| packages/better-schemic/lib/chunk-snp6gvcv.js | 1369 |
| packages/better-schemic/lib/chunk-gcmqdtdc.js | 58 |
| packages/better-schemic/lib/index.js | 23 |
| packages/better-schemic/lib/chunk-k8qpfr1z.js | 22 |
| packages/better-schemic/probe.ts | 21 |

#### table

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/chunk-963xgz1s.js | 46061 |
| packages/better-schemic/lib/chunk-cvsxxbcx.js | 7748 |
| packages/better-schemic/lib/chunk-snp6gvcv.js | 1369 |
| packages/better-schemic/lib/chunk-gcmqdtdc.js | 58 |
| packages/better-schemic/lib/index.js | 23 |
| packages/better-schemic/lib/chunk-k8qpfr1z.js | 22 |
| packages/better-schemic/probe.ts | 21 |

#### surql

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/chunk-963xgz1s.js | 46061 |
| packages/better-schemic/lib/chunk-cvsxxbcx.js | 7748 |
| packages/better-schemic/lib/chunk-snp6gvcv.js | 1369 |
| packages/better-schemic/lib/chunk-gcmqdtdc.js | 58 |
| packages/better-schemic/lib/index.js | 23 |
| packages/better-schemic/lib/chunk-k8qpfr1z.js | 22 |
| packages/better-schemic/probe.ts | 21 |

#### defineFunction

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/chunk-963xgz1s.js | 46061 |
| packages/better-schemic/lib/chunk-cvsxxbcx.js | 7748 |
| packages/better-schemic/lib/chunk-snp6gvcv.js | 1369 |
| packages/better-schemic/lib/chunk-gcmqdtdc.js | 58 |
| packages/better-schemic/lib/index.js | 23 |
| packages/better-schemic/lib/chunk-k8qpfr1z.js | 22 |
| packages/better-schemic/probe.ts | 21 |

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

