/* eslint-disable @typescript-eslint/consistent-type-imports -- Comments record the schema and SurrealSQL contracts where a rewrite would lose meaning. */
/**
 * Database APIs — `client.api.get/post/put/patch/delete(path, options)` invoking a server-side
 * `DEFINE API`. The SDK returns an envelope (`{ status, body, headers, request_id }`); the ORM
 * unwraps `body` and throws a structured error when `status >= 400`, so a failed endpoint never
 * looks like a successful empty body.
 *
 * `DEFINE API` defines it per method in ONE statement:
 * `DEFINE API "/articles" FOR get THEN { RETURN { status: 200, body: (SELECT * FROM article) }; } FOR post THEN { … };`
 */
/** Query parameters / headers for an API call. */
export type ApiRequestOptions = {
  /** Request headers (merged with the API's defaults). */
  headers?: Record<string, string>
  /** Query-string parameters (`?limit=10`). */
  query?: Record<string, boolean | number | string>
}

/** An API call that carries a body (`post`/`put`/`patch`/`delete`). */
export type ApiBodyOptions = {
  body?: unknown
} & ApiRequestOptions

/** One method of a declarative `defineApi` descriptor. */
export type ApiEndpoint = {
  readonly request?: import("../../pure").AnyField
  readonly response?: import("../../pure").AnyField
}

/** A typed API descriptor — `defineApi(path, { post: { request, response } })`. */
export type ApiDescriptor<P extends string, Spec extends Record<string, ApiEndpoint>> = {
  readonly kind: "api"
  readonly path: P
  readonly spec: Spec
}

/** The verb methods inferred from a descriptor's request/response schemas. */
export type TypedApi<Spec extends Record<string, ApiEndpoint>> = {
  [V in keyof Spec & string]: Spec[V] extends { request: infer Req }
    ? (
        body: Req extends import("../../pure").AnyField ? import("../../pure").App<Req> : unknown,
        options?: ApiBodyOptions,
      ) => Promise<
        Spec[V] extends { response: infer Res }
          ? Res extends import("../../pure").AnyField
            ? import("../../pure").App<Res>
            : unknown
          : unknown
      >
    : (
        options?: ApiRequestOptions,
      ) => Promise<
        Spec[V] extends { response: infer Res }
          ? Res extends import("../../pure").AnyField
            ? import("../../pure").App<Res>
            : unknown
          : unknown
      >
}

/** The five verbs `DEFINE API` supports, plus the declarative form `client.api(def)`. */
export type ApiOperations = {
  <const P extends string, const Spec extends Record<string, ApiEndpoint>>(
    descriptor: ApiDescriptor<P, Spec>,
  ): TypedApi<Spec>
  delete<T = unknown>(path: string, options?: ApiBodyOptions): Promise<T>
  /** `DEFINE API … FOR get` — the decoded response body. */
  get<T = unknown>(path: string, options?: ApiRequestOptions): Promise<T>
  patch<T = unknown>(path: string, options?: ApiBodyOptions): Promise<T>
  post<T = unknown>(path: string, options?: ApiBodyOptions): Promise<T>
  put<T = unknown>(path: string, options?: ApiBodyOptions): Promise<T>
}
