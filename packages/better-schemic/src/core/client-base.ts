/**
 * Side-effect-free foundation for the bound client: the disposable contract and the prototype
 * mixin. Kept apart from `./client` (which loads project config through `cli-kit`) so runtime
 * bundles can import the lifecycle seam without pulling tooling into the AOT graph.
 */

/** The neutral bound-client contract. A driver's client extends this and adds typed operations. */
export type OrmClientBase = {
  /** Close the underlying connection (managed; a BYO client is a no-op). */
  close(): Promise<void>
} & AsyncDisposable

/** Mixin the default `[Symbol.asyncDispose]` (= `close`) onto a client class's prototype. */
export function asyncDisposable(proto: { close(): Promise<void> }): void {
  ;(proto as { [Symbol.asyncDispose]?: () => Promise<void> })[Symbol.asyncDispose] =
    function (this: { close(): Promise<void> }): Promise<void> {
      return this.close()
    }
}
