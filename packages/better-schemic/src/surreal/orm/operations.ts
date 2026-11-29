/**
 * The delegate operation catalog. The runtime tables in `reads.ts` and `writes.ts` are the single
 * source of truth: adding an operation there without classifying it here is a compile error, and
 * classifying an operation that no delegate exposes is one too. Types, hooks and `$sql` previews all
 * derive from this one map, so they cannot drift apart.
 */
import type { createReadOperations } from "./reads"
import type { createWriteOperations } from "./writes"

/** The delegate-op families a hook (or plugin) classifies an operation by. */
export type OperationFamily = "create" | "delete" | "query" | "relate" | "update"

type RuntimeOperations = ReturnType<typeof createReadOperations> &
  ReturnType<typeof createWriteOperations>

/** The operations exposed directly on a delegate, and on `$sql`. */
export type DelegateOperation = Extract<keyof RuntimeOperations, string>

/** Every operation a hook can observe, including graph traversal (a deferred entry point). */
export type OperationKind = "graph" | DelegateOperation

/** The ONE classification map — exhaustive over the runtime operation tables. */
export const OPERATION_FAMILY = {
  aggregate: "query",
  count: "query",
  create: "create",
  createMany: "create",
  cursor: "query",
  delete: "delete",
  deleteMany: "delete",
  exists: "query",
  findFirst: "query",
  findMany: "query",
  findOne: "query",
  findUnique: "query",
  graph: "query",
  insert: "create",
  insertMany: "create",
  paginate: "query",
  patch: "update",
  relate: "relate",
  relateMany: "relate",
  search: "query",
  unrelate: "relate",
  unrelateMany: "relate",
  update: "update",
  updateEach: "update",
  updateMany: "update",
  upsert: "update",
  upsertDelta: "update",
  upsertDeltaMany: "update",
  upsertMany: "update",
} as const satisfies Record<OperationKind, OperationFamily>

/** The operations belonging to one family, derived from the classification map. */
export type OperationsOf<F extends OperationFamily> = {
  [K in OperationKind]: (typeof OPERATION_FAMILY)[K] extends F ? K : never
}[OperationKind]

export type ReadOperation = OperationsOf<"query">
export type CreateOperation = OperationsOf<"create">
export type UpdateOperation = OperationsOf<"update">
export type DeleteOperation = OperationsOf<"delete">
export type RelateOperation = OperationsOf<"relate">

/** The family of one operation — the ONE classification hooks and plugins share. */
export function operationFamily(operation: OperationKind): OperationFamily {
  return OPERATION_FAMILY[operation]
}

/** Reads — `SELECT`-family ops. */
export const isReadOperation = (operation: OperationKind): boolean =>
  operationFamily(operation) === "query"

/** Creation — `CREATE`/`INSERT`. */
export const isCreateOperation = (operation: OperationKind): boolean =>
  operationFamily(operation) === "create"

/** Mutation — `UPDATE`/`UPSERT`/`PATCH`. */
export const isUpdateOperation = (operation: OperationKind): boolean =>
  operationFamily(operation) === "update"
