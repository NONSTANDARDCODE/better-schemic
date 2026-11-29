/**
 * better-schemic — author SurrealDB schemas with Zod.
 *
 * The **authoring** surface and nothing else: define tables/relations with `s.*` (a drop-in for `z.*`)
 * and map JS <-> DB across Zod's two channels via codecs (`decode`/`encode`). This entry is
 * **side-effect-free** — importing it registers no driver and pulls in neither the DDL emit engine nor
 * the diff/migration engine, so `s.*` is safe in app bundles. The engine surfaces live in subpaths:
 *   - `better-schemic/driver`     — the `Driver` impl + `emit*` + the `registerDriver` side-effect.
 *   - `better-schemic/connection` — the `surrealConnection` factory + connection config types.
 *   - `better-schemic/query`      — the opt-in typed query builder.
 */

export { Surql, surql } from "./surql-tag"
export type { RecordIdValue, SurrealSession } from "surrealdb"
// The SDK surface apps need, re-exported so an app never has to depend on "surrealdb" directly —
// importing it from HERE guarantees a SINGLE package instance (the SDK's #private classes are
// nominally typed: two copies -> incompatible BoundQuery/RecordId types + instanceof misses).
// Works for npm installs (the peer dep is that same single copy) AND bun-link dev setups.
export {
  BoundQuery,
  DateTime,
  Decimal,
  Duration,
  Geometry,
  RecordId,
  RecordIdRange,
  StringRecordId,
  Surreal,
  Table,
  Uuid,
} from "surrealdb"
// Secret references for `DEFINE ACCESS` keys — `.jwt({ key: env("JWT_SECRET") })`. Re-exported from
// core's SIDE-EFFECT-FREE authoring subpath (so this index stays side-effect-free); the value resolves
// at apply via a SecretProvider and is never in source or migration files.
export { env, isSecretRef, secret, type SecretRef } from "../core/authoring"
// The catalog's arg/result types — `Frag<T>` is the typed-fragment alias (the `[T]` rule).
export type { FnArg, Frag } from "./fn"
// The shape-erased table def used to annotate schema-agnostic helpers. Type-, so the
// side-effect-free authoring entry stays free of the ORM runtime.
export type { AnyTableDef } from "./orm/types/schema"
export type {
  AnalyzerConfig,
  AnyField,
  AnyTableRef,
  App,
  ApplyPreset,
  AsymmetricJwtAlgorithm,
  BareId,
  CallArgs,
  CallArgsIn,
  CallArgValue,
  CheckPreset,
  CheckPresetIdempotent,
  Create,
  DiskannOptions,
  EventAsync,
  Expr,
  FieldRefs,
  Fields,
  Filter,
  FilterBuilder,
  Fragmentable,
  FulltextFieldOptions,
  FulltextOptions,
  HnswOptions,
  IdStrategy,
  JwtAlgorithm,
  JwtConfig,
  MergePresetShape,
  ParamConfig,
  PresetCols,
  PresetColumnConflict,
  PresetColumns,
  PresetEvent,
  PresetIndex,
  RecordIdFieldInit,
  RecordIdMode,
  RejectBadId,
  RejectNoDdl,
  SequenceConfig,
  Shape,
  SingletonIdOf,
  SnowballLanguage,
  StandaloneDef,
  StringIdsShape,
  SurrealMeta,
  SymmetricJwtAlgorithm,
  TableBuilder,
  TableConfig,
  TableEvent,
  TableIndex,
  TablePreset,
  Tokenizer,
  Update,
  Wire,
  WithSmartId,
  ZShape,
} from "./pure"
export {
  AccessDef,
  AnalyzerDef,
  BearerAccessDef,
  CallQuery,
  DatabaseAccessDef,
  defineAccess,
  defineAnalyzer,
  defineEvent,
  defineFn,
  defineFunction,
  defineParam,
  defineSequence,
  defineSingleton,
  defineView,
  EventDef,
  formatForAssert,
  FunctionDef,
  isParamRef,
  isRange,
  JwtAccessDef,
  NamespaceAccessDef,
  objectFieldsRegistry,
  param,
  ParamDef,
  ParamRef,
  Range,
  range,
  type RangeBound,
  type RangeSpec,
  RecordAccessDef,
  RecordIdField,
  relation,
  RelationDef,
  s,
  SequenceDef,
  SField,
  surrealTypeRegistry,
  SystemView,
  table,
  TableDef,
  UnscopedAccessDef,
  ViewBuilder,
} from "./pure"
/** Type a `database/seed/*.ts` default export: `export default defineSeed(async (db, ctx) => { … })`. */
export { defineSeed, type SeedFn } from "./seed"
export { type QueryShapeArg, selectQuery, surqlWith, TypedBoundQuery } from "./surql/typed-bound"
