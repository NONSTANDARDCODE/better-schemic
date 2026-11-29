/**
 * `better-schemic/orm` — the repository-style ORM over SurrealDB.
 *
 * ```ts
 * import { Surreal } from "better-schemic";        // the SDK is re-exported by authoring
 * import { orm } from "better-schemic/orm";
 * import { schema } from "./schema";
 *
 * const db = new Surreal();
 * await db.connect("wss://localhost:8000/rpc");
 * await db.use({ namespace: "app", database: "main" });
 *
 * const client = orm(db, { schema });
 * // M1: await client.users.findMany({ where: { active: true } });
 * ```
 *
 * Authoring (`s.*`, `table`, `relation`, `defineFunction`, `surql`) stays in the root
 * entry — this subpath  consumes it. The typed query surface documents it in
 * `docs/ORM-COVERAGE.md` (surface) and `docs/orm-syntax-map.md` (live-verified SurrealQL).
 */
export { defineFn, param } from "../pure"
export type {
  AiCatalog,
  AiCatalogOptions,
  AiCatalogSchema,
  AiMessage,
  AiPolicy,
  AiProvider,
  AiQueryOptions,
  AiQueryResult,
  AiRegistry,
  AiSurface,
  AiTelemetryEvent,
  AiTool,
  AiToolOptions,
  AiToolResult,
  Procedure,
} from "./ai"
export {
  createAiCatalog,
  createAiPolicy,
  createAiRegistry,
  createAiSurface,
  createAiTool,
  createContextTools,
  defineProcedure,
  normalizeSql,
  statementCount,
  validateGeneratedSql,
} from "./ai"
export { createApiOperations, defineApi } from "./api"
export { type BatchTuple, createBatchOperation } from "./batch"
export {
  type Client,
  clientRef,
  ClientRuntime,
  createOrmClientFactory,
  orm,
  type OrmClientFactory,
  type OrmOptions,
  type OrmSurface,
  type SchemaArg,
  setClientResolver,
} from "./client"
export { clientFromConfig, createOrm, type CreateOrmOptions, type OrmAuth } from "./connect"
export {
  createDelegate,
  type Delegate,
  type DelegateContext,
  type ModelDelegate,
  type ModelInfo,
  type ModelKind,
  type RelationDelegate,
  type SqlPreviewDelegate,
} from "./delegate"
export {
  describeSchema,
  type FieldDescriptor,
  type FunctionDescriptor,
  type SchemaDescriptor,
  type TableDescriptor,
} from "./describe"
export {
  isAssertionFailed,
  isNotFound,
  isOrmError,
  isPermissionDenied,
  isPolicyViolation,
  isSerializationFailure,
  isTenantViolation,
  isTransactionRollback,
  isUniqueViolation,
  isUnsupportedCapability,
  isValidationError,
  isWriteConflict,
  normalizeError,
  OrmError,
  type OrmErrorCode,
  type OrmErrorOptions,
  type ValidationIssue,
} from "./errors"
export {
  execute,
  type ExecuteOptions,
  type ExecuteResult,
  type ExecutionControls,
  type Queryable,
  sqlPreview,
  type Statement,
  statementParts,
} from "./execute"
export { graphFragment } from "./graph"
export { createQueryLogger, resolveLogger } from "./logger"
export type {
  ColumnMeta,
  EdgeRef,
  FieldFamily,
  FunctionMeta,
  LinkMeta,
  ModelMeta,
  RecordLinkMeta,
  RelationEndpoints,
  SchemaIndex,
  SchemalessMeta,
  TableMeta,
} from "./meta"
export { definePlugin, isPlugin, type PluginPipeline } from "./plugins"
export type { RawOperations, RawQueryTag, RawTag } from "./raw"
export {
  attachSql,
  attachThrow,
  type BatchResult,
  type ExecutionControlsResult,
  type ExecutionControlsState,
  lazyResult,
  type NotFoundInfo,
  type PreparedResult,
  type PreparedStatement,
  type RowHelpers,
  type SqlPreview,
  type StatementResult,
  statementResult,
  type ThrowingResult,
} from "./results"
export { buildSchemaIndex, isSchemaDef, schema } from "./schema"
export {
  clampSearchLimit,
  defineSearch,
  SEARCH_DEFAULT_LIMIT,
  SEARCH_EF,
  SEARCH_MAX_LIMIT,
  SEARCH_MIN_SIMILARITY,
  SEARCH_RRF_K,
} from "./search"
export {
  defineGlossary,
  defineMetric,
  type GlossaryTerm,
  lineage,
  type LineageEntry,
  type MetricDef,
  type MetricOp,
} from "./semantic"
export type {
  AdminOperations,
  DbInfo,
  ExportOptions,
  NsInfo,
  RootInfo,
  ServerVersion,
  TableInfo,
} from "./types/admin"
export type {
  ApiBodyOptions,
  ApiDescriptor,
  ApiEndpoint,
  ApiOperations,
  ApiRequestOptions,
  TypedApi,
} from "./types/api"
export type { AuthOperations } from "./types/auth"
export type {
  CallContext,
  ContextAuth,
  ContextScope,
  OperationContext,
  ResolvedContext,
} from "./types/context"
export type { FnArgs, FnCall, FnMethod, FnReturn, FnSurface } from "./types/fn"
export type {
  AfterHookPayload,
  CreateOperation,
  DeleteOperation,
  ErrorHookPayload,
  HookPayload,
  Hooks,
  OperationKind,
  RawAfterHookPayload,
  RawErrorHookPayload,
  RawHookPayload,
  RawOperation,
  ReadOperation,
  RelateOperation,
  TransactionAfterHookPayload,
  TransactionHookPayload,
  TransactionRollbackHookPayload,
  UpdateOperation,
} from "./types/hooks"
export type {
  CountIncludeOptions,
  EdgeIncludeArg,
  EdgeIncludeOptions,
  IncludeArg,
  LinkIncludeArg,
  LinkIncludeOptions,
  WithIncludes,
} from "./types/include"
export type {
  ExplainPolicy,
  LogContext,
  LogFormat,
  LoggerLevel,
  LoggerOption,
  LoggerOptions,
  LoggerPreset,
  LogPhase,
  LogStatement,
  LogStatementResult,
  QueryLogEvent,
  QueryLogger,
  ResolvedLoggerOptions,
} from "./types/logger"
export type {
  Operation,
  OperationArgsMap,
  Plugin,
  PluginArgs,
  PluginClientContext,
  PluginClientExtras,
  PluginContext,
  PluginModelContext,
  PluginModelExtras,
  PluginSetupContext,
  PluginSpec,
  PluginState,
} from "./types/plugins"
export type { RawDefaults, RawMeta, RawOptions, RawSource, RawStatements } from "./types/raw"
export type {
  AdjacentEdgeAliases,
  EdgeAliases,
  EdgeAliasKeys,
  EdgeDefAt,
  EdgeTargetDefs,
  EdgeTargetNames,
  EndpointNames,
  LinkKeys,
  LinkTargetDefs,
  LinkTargetNames,
  ManyLinkKeys,
  SingleLinkKeys,
} from "./types/relations"
export type {
  AnyFunctionDef,
  AnyRelationDef,
  AnyTableDef,
  AppAt,
  DefAtName,
  DefName,
  DefsAtNames,
  DefsByName,
  ElementOf,
  FunctionAt,
  FunctionKeys,
  ModelKeys,
  RelationAt,
  RelationKeys,
  SchemaDef,
  SchemaEntry,
  SchemaInput,
  SchemalessKeys,
  SchemaOf,
  TableAt,
  TableKeys,
} from "./types/schema"
export type { SearchArgs, SearchFuse, SearchResult, SearchSource } from "./types/search"
export type {
  AggField,
  AggOperand,
  AggregateArgs,
  AggregateEntry,
  AggregateSelect,
  AggregateShape,
  Aggregator,
  CallbackShape,
  CountArgs,
  FindManyArgs,
  FindManyResult,
  FindOneArgs,
  FindOneResult,
  FindUniqueArgs,
  FindUniqueResult,
  FragmentResult,
  GroupByKey,
  HavingArg,
  OrderByArg,
  OrderByCallback,
  OrderByDirection,
  OrderByEntry,
  OrderByInput,
  PathValue,
  RangeArg,
  ReadArgs,
  ResultOf,
  SelectArg,
  SelectCallback,
  SelectedOf,
  SelectedShape,
  SelectEntry,
  SelectExpr,
  SelectObject,
  Simplify,
  WithArg,
} from "./types/select"
export type { UniqueTargetWhere } from "./types/select"
export type {
  RetryOptions,
  RetryReason,
  TransactionClient,
  TransactionDefaults,
  TransactionOptions,
  UnsupportedPolicy,
} from "./types/transaction"
export type {
  AnyFilter,
  ArrayFilter,
  ComparisonFilter,
  EdgeDirection,
  FamilyOf,
  FieldFilter,
  FieldFilterObject,
  FilterInput,
  Fragment,
  FullTextFilter,
  GeometryFilter,
  OrderedFilter,
  PathFilter,
  RecordFilter,
  RowRefs,
  ScalarShorthand,
  StringFilter,
  UniversalFilter,
  ValueShorthand,
  Where,
  WhereCallback,
  WhereInput,
  WherePaths,
} from "./types/where"
export type {
  AdjustmentModifiers,
  ArithmeticAdjustment,
  ArithmeticValue,
  BatchWriteResult,
  CreateArgs,
  CreateData,
  CreatedResult,
  CreateManyArgs,
  CreatePlainArgs,
  CreateRelateArg,
  CreateRelateArgs,
  Decrement,
  DeleteArgs,
  DeletedResult,
  DeleteManyArgs,
  DeltaKey,
  EndpointInput,
  FieldDelta,
  Increment,
  InferWriteResult,
  InsertArgs,
  InsertManyArgs,
  OnDuplicate,
  PatchArgs,
  PatchOp,
  RelateArgs,
  RelateManyArgs,
  RowOf,
  UnrelateArgs,
  UnrelateManyArgs,
  UpdateArgs,
  UpdateData,
  UpdatedResult,
  UpdateEachArgs,
  UpdateEachItem,
  UpdateManyArgs,
  UpdateMode,
  UpdateWriteData,
  UpsertArgs,
  UpsertDeltaArgs,
  UpsertDeltaFor,
  UpsertDeltaManyArgs,
  UpsertDeltaResult,
  UpsertManyArgs,
  WriteData,
  WriteMeta,
  WriteProjection,
  WriteResultOf,
  WriteReturn,
  WriteValue,
  WrittenResult,
} from "./types/write"
export type { ParseMode, SafeParseResult, ValidateDelegate } from "./validate"
