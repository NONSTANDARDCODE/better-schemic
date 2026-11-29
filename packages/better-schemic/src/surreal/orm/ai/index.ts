/* eslint-disable @typescript-eslint/consistent-type-imports, unicorn/prefer-export-from -- The AI surface compiles prompts at build time; hash/identifier loops, literal limits and telemetry contracts are part of the declared API. */
/** The `better-schemic/orm` AI surface — provider-agnostic, derived entirely from declarations. */
import type { DelegateContext } from "../delegate"

import { createAiCatalog } from "./context"
import { createAiPolicy } from "./policy"
import { createAiQuery } from "./query"
import { createAiRegistry, createAiTool, createContextTools, defineProcedure } from "./tool"
import type { AiCatalogSchema, AiProvider, AiSurface } from "./types"

export {
  createAiCatalog,
  createAiPolicy,
  createAiQuery,
  createAiRegistry,
  createAiTool,
  defineProcedure,
}
export { normalizeSql, statementCount, validateGeneratedSql } from "./query"
export { createContextTools } from "./tool"
export type * from "./types"

/** Build the client-level `ai` object (one fixed member, assigned in the constructor). */
export function createAiSurface(ctx: DelegateContext, provider?: AiProvider): AiSurface {
  return Object.freeze({
    context: (schema: AiCatalogSchema, options?: import("./types").AiCatalogOptions) =>
      createAiCatalog(schema, options),
    contextTools: createContextTools,
    policy: createAiPolicy,
    query: createAiQuery(ctx, provider),
    registry: createAiRegistry,
    tool: createAiTool,
  })
}
