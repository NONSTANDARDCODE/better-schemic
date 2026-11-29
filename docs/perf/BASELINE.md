# Size baseline (reproducible)

Generated 2026-11-29T15:56:46.362Z with Bun 1.4.6 / esbuild 0.28.2.
Re-run: `bun scripts/size-matrix.ts`. Every row is a one-line bundler entry importing one export.

## Published package

npm pack: **1589.6 KiB** tarball, **6458.9 KiB** unpacked, 426 files.
By extension: .js 3700.6 KiB · .ts 2710.2 KiB · .md 40.8 KiB · .json 6.3 KiB · other 1.0 KiB.

## Per-export matrix

| Export | Subpath | esbuild incl (min / gzip / br) | esbuild ext (min / gzip / br) | Bun incl gzip | Bun ext gzip |
| --- | --- | ---: | ---: | ---: | ---: |
| AccessDef | . | 586.4 KiB / 132.5 KiB / 109.5 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| AnalyzerDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| BearerAccessDef | . | 586.4 KiB / 132.5 KiB / 109.7 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| BoundQuery | . | 586.4 KiB / 132.5 KiB / 109.5 KiB | 61.6 KiB / 17.7 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| CallQuery | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| DatabaseAccessDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| DateTime | . | 586.4 KiB / 132.5 KiB / 109.4 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| Duration | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| Decimal | . | 586.4 KiB / 132.5 KiB / 109.7 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| defineAccess | . | 586.5 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.8 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| defineSingleton | . | 586.8 KiB / 132.6 KiB / 109.6 KiB | 62.0 KiB / 17.9 KiB / 15.9 KiB | 73.8 KiB | 17.9 KiB |
| defineView | . | 586.6 KiB / 132.6 KiB / 109.6 KiB | 61.8 KiB / 17.8 KiB / 15.8 KiB | 73.8 KiB | 17.9 KiB |
| defineParam | . | 586.8 KiB / 132.6 KiB / 109.7 KiB | 62.0 KiB / 17.8 KiB / 15.9 KiB | 73.8 KiB | 17.9 KiB |
| defineEvent | . | 586.7 KiB / 132.6 KiB / 109.7 KiB | 61.9 KiB / 17.8 KiB / 15.8 KiB | 73.8 KiB | 17.9 KiB |
| defineSequence | . | 587.3 KiB / 132.7 KiB / 109.7 KiB | 62.5 KiB / 18.0 KiB / 15.9 KiB | 73.9 KiB | 18.0 KiB |
| defineAnalyzer | . | 586.5 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.8 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| defineSeed | . | 586.5 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| defineFunction | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| EventDef | . | 586.6 KiB / 132.6 KiB / 109.6 KiB | 61.8 KiB / 17.8 KiB / 15.8 KiB | 73.8 KiB | 17.9 KiB |
| env | . | 586.5 KiB / 132.5 KiB / 109.7 KiB | 61.7 KiB / 17.8 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| FunctionDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| formatForAssert | . | 586.6 KiB / 132.6 KiB / 109.7 KiB | 61.7 KiB / 17.8 KiB / 15.8 KiB | 73.8 KiB | 17.9 KiB |
| Geometry | . | 586.4 KiB / 132.5 KiB / 109.5 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| isSecretRef | . | 586.6 KiB / 132.5 KiB / 109.6 KiB | 61.8 KiB / 17.8 KiB / 15.8 KiB | 73.8 KiB | 17.9 KiB |
| isParamRef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| isRange | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| JwtAccessDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| NamespaceAccessDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| objectFieldsRegistry | . | 586.4 KiB / 132.5 KiB / 109.7 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| ParamDef | . | 586.4 KiB / 132.5 KiB / 109.7 KiB | 61.6 KiB / 17.7 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| ParamRef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| RecordId | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| RecordIdRange | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| relation | . | 586.5 KiB / 132.5 KiB / 109.6 KiB | 61.7 KiB / 17.8 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| RelationDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.8 KiB | 73.8 KiB | 17.8 KiB |
| range | . | 587.0 KiB / 132.7 KiB / 109.7 KiB | 62.2 KiB / 17.9 KiB / 15.9 KiB | 73.9 KiB | 18.0 KiB |
| RecordAccessDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| Range | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| RecordIdField | . | 586.4 KiB / 132.5 KiB / 109.7 KiB | 61.6 KiB / 17.7 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| Surreal | . | 709.0 KiB / 167.1 KiB / 138.5 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 108.2 KiB | 17.8 KiB |
| StringRecordId | . | 586.4 KiB / 132.5 KiB / 109.5 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| selectQuery | . | 586.6 KiB / 132.6 KiB / 109.6 KiB | 61.8 KiB / 17.8 KiB / 15.8 KiB | 73.8 KiB | 17.9 KiB |
| surqlWith | . | 586.6 KiB / 132.5 KiB / 109.6 KiB | 61.7 KiB / 17.8 KiB / 15.8 KiB | 73.8 KiB | 17.9 KiB |
| secret | . | 586.5 KiB / 132.5 KiB / 109.6 KiB | 61.7 KiB / 17.8 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| surql | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| s | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| SequenceDef | . | 587.3 KiB / 132.7 KiB / 109.8 KiB | 62.5 KiB / 17.9 KiB / 15.9 KiB | 73.9 KiB | 18.0 KiB |
| Surql | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| SystemView | . | 586.4 KiB / 132.5 KiB / 109.5 KiB | 61.6 KiB / 17.7 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |
| SField | . | 586.4 KiB / 132.5 KiB / 109.5 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| surrealTypeRegistry | . | 586.4 KiB / 132.5 KiB / 109.4 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| Table | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| table | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| TypedBoundQuery | . | 586.5 KiB / 132.5 KiB / 109.6 KiB | 61.7 KiB / 17.8 KiB / 15.8 KiB | 73.8 KiB | 17.9 KiB |
| TableDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| Uuid | . | 586.4 KiB / 132.5 KiB / 109.5 KiB | 61.6 KiB / 17.7 KiB / 15.7 KiB | 73.7 KiB | 17.8 KiB |
| UnscopedAccessDef | . | 586.4 KiB / 132.5 KiB / 109.6 KiB | 61.6 KiB / 17.7 KiB / 15.8 KiB | 73.7 KiB | 17.8 KiB |

## Realistic consumers

| Fixture | incl gzip | ext gzip | cold import (median of 20) |
| --- | ---: | ---: | ---: |
| schema-only | 132.5 KiB | 17.8 KiB | 70 ms |
| orm-full | 205.0 KiB | 89.8 KiB | 85 ms |
| orm+plugins | 224.0 KiB | 109.1 KiB | 90 ms |
| connection | 240.2 KiB | 90.8 KiB | 83 ms |
| config | 199.6 KiB | 84.7 KiB | 85 ms |
| cli | 231.7 KiB | 71.2 KiB | 102 ms |

## Metafile — why the light exports are not light

### published lib (pre-bundled)

#### s

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/index.js | 63074 |
| packages/better-schemic/probe.ts | 21 |

#### table

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/index.js | 63074 |
| packages/better-schemic/probe.ts | 21 |

#### surql

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/index.js | 63074 |
| packages/better-schemic/probe.ts | 21 |

#### defineFunction

| input | bytes in output |
| --- | ---: |
| packages/better-schemic/lib/index.js | 63074 |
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

