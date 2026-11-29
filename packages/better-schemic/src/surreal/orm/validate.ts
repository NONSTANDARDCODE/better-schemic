/* eslint-disable write-good-comments/write-good-comments, @typescript-eslint/explicit-function-return-type, @typescript-eslint/explicit-module-boundary-types, @typescript-eslint/no-unnecessary-condition -- Boundary helpers are cast to the public delegate types; comments describe the schema contract. */
/**
 * Delegate-level validation helpers — validate data at the application boundary with the SAME
 * `s.*` schemas that type the ORM, without writing a second schema or hitting the database.
 */
import { z } from "zod"

import { type App, SField } from "../pure"

import type { DelegateContext } from "./delegate"
import { OrmError, type ValidationIssue } from "./errors"
import type { ModelMeta } from "./meta"
import type { AnyTableDef } from "./types/schema"

/** Which shape to validate against. */
export type ParseMode = "create" | "row" | "update"

/** The result of `safeParse` — never throws. */
export type SafeParseResult<T> =
  | { readonly data: T; readonly success: true }
  | { readonly error: OrmError; readonly success: false }

function schemaFor(meta: ModelMeta, mode: ParseMode): z.ZodType {
  const object = (meta as unknown as { def?: { object?: z.ZodObject } }).def?.object
  const shape = object?.shape
  if (!shape) {
    throw new OrmError("SchemaInvalid", `safeParse: "${meta.name}" has no field shape.`, {
      operation: "safeParse",
      table: meta.name,
    })
  }
  const fields: Record<string, z.ZodType> = {}
  Object.entries(shape).forEach(([key, field]) => {
    if (key === "id") return // generated/assigned by the server, never an input
    const value = field as unknown
    if (value instanceof SField && value.surreal.computed !== undefined) return // read-only
    fields[key] = (value instanceof SField ? value.schema : value) as z.ZodType
  })
  if (mode === "update") return z.object(fields).partial()
  if (mode === "row") return z.object({ id: z.any(), ...fields })
  return z.object(fields)
}

/** Build the typed `safeParse`/`parse` pair a delegate exposes. */
export function createValidateOperations(meta: ModelMeta, _ctx: DelegateContext) {
  const parseWith = (value: unknown, mode: ParseMode): SafeParseResult<unknown> => {
    const result = schemaFor(meta, mode).safeParse(value)
    if (result.success) return { data: result.data, success: true }
    const issues: ValidationIssue[] = result.error.issues.map((raw) => ({
      ...("expected" in raw && raw.expected === undefined ? {} : {}),
      message: raw.message,
      path: raw.path.join("."),
    }))
    return {
      error: new OrmError(
        "ValidationError",
        `${meta.name}: ${issues.length} validation error${issues.length === 1 ? "" : "s"}.`,
        { details: issues, issues, operation: "safeParse", table: meta.name },
      ),
      success: false,
    }
  }
  return {
    parse: (value: unknown, options?: { mode?: ParseMode }): unknown => {
      const result = parseWith(value, options?.mode ?? "create")
      if (!result.success) throw result.error
      return result.data
    },
    safeParse: (value: unknown, options?: { mode?: ParseMode }): SafeParseResult<unknown> =>
      parseWith(value, options?.mode ?? "create"),
  }
}

/** The app-level input shape of a table def (the `s.*` fields, without `id`). */
type InputOf<TD extends AnyTableDef> = Omit<App<TD>, "id">

/** The delegate-facing types (the runtime factories above are cast to these at the delegate). */
export type ValidateDelegate<TD extends AnyTableDef> = {
  /** Validate at the API boundary — returns a typed value or an `OrmError` with ALL issues. */
  parse(value: Partial<InputOf<TD>>, options: { mode: "update" }): Partial<InputOf<TD>>
  parse(value: InputOf<TD>, options?: { mode?: "create" | "row" }): InputOf<TD>
  /** Non-throwing counterpart of `parse`. */
  safeParse(value: unknown, options?: { mode?: ParseMode }): SafeParseResult<InputOf<TD>>
}
