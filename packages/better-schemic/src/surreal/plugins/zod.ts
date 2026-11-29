/* eslint-disable @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unnecessary-type-conversion -- Comments record the schema and SurrealSQL contracts where a rewrite would lose meaning. */
/**
 * `better-schemic/plugins/zod` — check a write's `data` with your own Zod schemas
 * before it compiles (the table codec already validates literal fields; this adds app-level rules
 * and produces a `ValidationError` carrying the Zod issue path).
 *
 * ```ts
 * import { zod } from "./zod";
 * const client = orm(db, {
 * schema,
 * plugins: [zod({ schemas: { user: z.object({ email: z.email() }) } })],
 * });
 * ```
 */
import type { z } from "zod"

import { stripAdjustments } from "../orm/arithmetic"
import { OrmError, type ValidationIssue } from "../orm/errors"
import { isCreateOperation, isUpdateOperation } from "../orm/hooks"
import { definePlugin } from "../orm/plugins"
import type { Plugin } from "../orm/types/plugins"

/** The zod plugin options. */
export type ZodPluginOptions = {
  /** A Zod schema per PHYSICAL table name (`user`, `likes`, …). */
  readonly schemas: Record<string, z.ZodType>
  /** Which write families to check (default: both). */
  readonly validate?: {
    readonly create?: boolean
    readonly update?: boolean
  }
}

/** Check one payload (or every item of a batch) with `schema`. */
function validateData(schema: z.ZodType, data: unknown, operation: string, table: string): void {
  const items = Array.isArray(data) ? data : [data]
  const issues: ValidationIssue[] = []
  items.forEach((item, index) => {
    const result = schema.safeParse(item)
    if (result.success) return

    result.error.issues.forEach((raw) => {
      const issue = raw as z.core.$ZodIssue & { expected?: string; received?: unknown }
      const prefix = Array.isArray(data) ? `[${index}]` : ""
      issues.push({
        ...(issue.expected === undefined ? {} : { expected: String(issue.expected) }),
        message: issue.message,
        ...(issue.received === undefined ? {} : { received: issue.received }),
        path: `${prefix}${issue.path.join(".")}`,
      })
    })
  })
  if (issues.length === 0) return

  const first = issues[0]
  throw new OrmError(
    "ValidationError",
    `zod: ${operation} on "${table}": ${issues.length} validation error${issues.length === 1 ? "" : "s"} (first at "${first?.path}": ${first?.message}).`,
    {
      details: issues,
      field: first?.path,
      issues,
      operation,
      table,
    },
  )
}

/** The `zod` validation plugin. */
export function zod(options: ZodPluginOptions): Plugin {
  const validate = {
    create: options.validate?.create !== false,
    update: options.validate?.update !== false,
  }
  return definePlugin({
    config: options,
    description: "Validate write data with Zod schemas.",
    id: "better-schemic/zod",
    name: "Zod",
    transform(op) {
      // Per-call opt-out for trusted bulk writes; the table codec still checks literal fields.
      if (op.args.validated === false) return
      const isCreate = isCreateOperation(op.kind)
      const isUpdate = isUpdateOperation(op.kind)
      if (!isCreate && !isUpdate) return

      if (isCreate && !validate.create) return

      if (isUpdate && !validate.update) return

      const schema = options.schemas[op.table] as undefined | z.ZodType
      if (!schema) return

      // `{ increment/decrement: n }` wrappers become their operand so the app schema validates
      // the numeric value, not the marker object (the compiler lowers them to `SET f ±= $p`).
      const data = stripAdjustments(op.args.data)
      if (data === undefined) return

      validateData(schema, data, op.kind, op.table)
    },
  })
}
