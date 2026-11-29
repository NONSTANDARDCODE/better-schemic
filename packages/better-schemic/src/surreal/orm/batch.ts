/* eslint-disable write-good-comments/write-good-comments -- The comment records the atomic round-trip contract that the executor enforces. */
/**
 * `client.batch(...)` — several already-compiled delegate operations in ONE atomic round-trip,
 * with a typed tuple result. The per-op statements and decoders are attached by `reads.ts`/
 * `writes.ts` via `batchPlanKey`; this module only assembles and replays them.
 */
import { contextOption } from "./context"
import type { DelegateContext } from "./delegate"
import { execute } from "./execute"
import {
  attachExecutionControls,
  type Batchable,
  batchPlanKey,
  type ExecutionControlsResult,
  type ExecutionControlsState,
  lazyResult,
} from "./results"

/** A batch of operations resolves to their results, positionally. */
export type BatchTuple<R extends readonly unknown[]> = Promise<{ [I in keyof R]: R[I] }> &
  ExecutionControlsResult

/** Build the runtime `client.batch(...)` closure. */
export function createBatchOperation(ctx: DelegateContext) {
  return <const R extends readonly unknown[]>(
    ...ops: { [I in keyof R]: Batchable<R[I]> }
  ): BatchTuple<R> => {
    if (ctx.inTransaction) {
      throw new Error(
        "client.batch(): a batch is already atomic — it cannot run inside a transaction.",
      )
    }

    const plans = ops.map((op, index) => {
      const plan = op[batchPlanKey]
      if (!plan) {
        throw new Error(
          `client.batch(): argument ${index} was not compiled by a delegate operation (no batch plan).`,
        )
      }
      return plan
    })
    const statements = plans.flatMap((plan) => plan.statements)
    const controls: ExecutionControlsState = ctx.signal === undefined ? {} : { signal: ctx.signal }
    const run = (): Promise<unknown[]> =>
      execute(ctx.conn, {
        ...contextOption(ctx),
        operation: "batch",
        statements,
        table: plans[0]?.table,
        transactional: true,
        ...(controls.requestTimeout === undefined
          ? {}
          : { requestTimeout: controls.requestTimeout }),
        ...(controls.retry === undefined ? {} : { retry: controls.retry }),
        ...(controls.signal === undefined ? {} : { signal: controls.signal }),
      }).then((out) => {
        let at = 0
        return plans.map((plan) => {
          const rows = out.rows.slice(at, at + plan.statements.length)
          at += plan.statements.length
          return plan.decode(rows)
        })
      })
    return attachExecutionControls(lazyResult(run), controls) as BatchTuple<R>
  }
}
