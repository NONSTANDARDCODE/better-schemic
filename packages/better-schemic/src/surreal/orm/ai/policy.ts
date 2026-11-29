/* eslint-disable @typescript-eslint/no-magic-numbers, write-good-comments/write-good-comments -- The AI surface compiles prompts at build time; hash/identifier loops, literal limits and telemetry contracts are part of the declared API. */
/** Declarative AI execution policy — every guard named here is enforced by the ORM. */
import type { AiPolicy } from "./types"

const DEFAULTS = {
  allowedCapabilities: ["select", "explain"],
  backoff: { kind: "jitter", respectRetryAfter: true, steps: ["200ms", "600ms"] },
  limit: 50,
  readOnly: true,
  retries: { attempts: 1, retryable: ["parse", "unknown-field", "timeout", "conflict"] },
  timeout: "2s",
} as const

/** Build a frozen policy, rejecting contradictory declarations at the call site. */
export function createAiPolicy(options: AiPolicy = {}): AiPolicy {
  if (options.limit !== undefined && (!Number.isInteger(options.limit) || options.limit < 1))
    throw new Error("ai.policy: limit must be a positive integer.")

  if (options.readOnly === false && options.readRole !== undefined)
    throw new Error("ai.policy: readOnly:false cannot name a readRole.")

  const attempts = options.retries?.attempts ?? DEFAULTS.retries.attempts
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 5)
    throw new Error("ai.policy: retries.attempts must be an integer between 1 and 5.")

  return Object.freeze({
    ...DEFAULTS,
    ...options,
    backoff: { ...DEFAULTS.backoff, ...options.backoff },
    retries: { ...DEFAULTS.retries, ...options.retries },
  })
}

/** Which failure classes may be retried (permission and empty results never are). */
export function isRetryable(policy: AiPolicy, code: string): boolean {
  const codes = policy.retries?.retryable ?? DEFAULTS.retries.retryable
  return codes.includes(code as never)
}

/** Parse a short `200ms`/`2s` duration; unknown spellings give 0. */
export function durationMs(text: string | undefined): number {
  if (text === undefined) return 0
  const match = /^(\d+)\s*(ms|s)$/u.exec(text)
  if (!match) return 0
  const value = Number(match[1])
  return match[2] === "s" ? value * 1000 : value
}
