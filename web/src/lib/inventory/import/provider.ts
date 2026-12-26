/**
 * Which model reads the spreadsheets, and what it costs. Kept in one plain
 * module — no "server-only" — because the route handler bills against it and
 * the confirm step quotes it before the user commits.
 */

/** Named in the UI, so the person knows where their sheet is going. */
export const PROVIDER_NAME = "OpenAI"

/**
 * Override with OPENAI_MODEL. A dated snapshot (`gpt-5.4-mini-2026-03-17`)
 * pins the behaviour if a floating alias ever shifts under you.
 *
 * Note that OpenAI's published model list covers only the current generation,
 * so a model missing from it may still be served — ask the account what it can
 * reach (`GET /v1/models`) rather than trusting the docs page to be complete.
 */
export const DEFAULT_MODEL = "gpt-5.4-mini"

export interface ModelRate {
  /** $ per million tokens. */
  input: number
  output: number
  /** Multiplier applied to the input rate for cached tokens. */
  cacheRead: number
}

/**
 * From OpenAI's published model list. Deliberately not exhaustive: a model
 * absent here reports its token counts with no dollar figure, which is the
 * honest outcome. Guessing a rate would put a wrong number in front of the
 * person paying.
 */
export const MODEL_RATES: Record<string, ModelRate> = {
  "gpt-6-astra": { input: 10, output: 50, cacheRead: 0.1 },
  "gpt-6.1-sol": { input: 2, output: 10, cacheRead: 0.05 },
  "gpt-6.1-terra": { input: 1, output: 5, cacheRead: 0.05 },
  "gpt-6-luna": { input: 0.1, output: 0.5, cacheRead: 0.1 },
}

/** Undefined when this model's price isn't known — callers must handle that. */
export function rateFor(model: string): ModelRate | undefined {
  return MODEL_RATES[model]
}

/** What the model reported it used, and what that cost — null when unpriced. */
export interface Usage {
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  costUsd: number | null
}
