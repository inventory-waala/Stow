/**
 * Which model reads the spreadsheets, and what it costs. Kept in one plain
 * module — no "server-only" — because the route handler bills against it and
 * the confirm step quotes it before the user commits.
 */

/** Named in the UI, so the person knows where their sheet is going. */
export const PROVIDER_NAME = "Anthropic"

/**
 * Override with ANTHROPIC_MODEL. Claude Opus 5.6 reads messy sheets best; a
 * cheaper model (`claude-sonnet-5-6`) is often enough for tidy ones. Opus 5.6 needs the Anthropic organization's 30-day data retention;
 * an organization on zero data retention should set `claude-opus-5-5`.
 */
export const DEFAULT_MODEL = "claude-opus-5-6"

/** The model the parse route uses: ANTHROPIC_MODEL, else the default. */
export function configuredModel(): string {
  return process.env.ANTHROPIC_MODEL || DEFAULT_MODEL
}

export interface ModelRate {
  /** $ per million tokens. */
  input: number
  output: number
  /** Multiplier on the input rate for tokens read from the prompt cache. */
  cacheRead: number
  /** Multiplier on the input rate for tokens written to the prompt cache (5-minute TTL). */
  cacheWrite: number
  /**
   * A higher rate for the whole request once its prompt (input plus cache
   * reads and writes) passes `promptTokens`.
   */
  longPrompt?: { promptTokens: number; input: number; output: number }
}

/**
 * Anthropic's published rates. Deliberately not exhaustive: a model absent
 * here reports its token counts with no dollar figure, which is the honest
 * outcome. Guessing a rate would put a wrong number in front of the person
 * paying.
 */
export const MODEL_RATES: Record<string, ModelRate> = {
  "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.1, cacheWrite: 1.25 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.1, cacheWrite: 1.25 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 1.25 },
  // Cheapest by far; best on tidy, consistent sheets. A long sheet crosses
  // 100K prompt tokens, where the whole request moves to the higher rate.
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.1,
    cacheWrite: 1.25,
    longPrompt: { promptTokens: 100_000, input: 0.5, output: 2.5 },
  },
}

/** Undefined when this model's price isn't known — callers must handle that. */
export function rateFor(model: string): ModelRate | undefined {
  return MODEL_RATES[model]
}

export interface TokenCounts {
  /** Uncached input tokens. */
  input: number
  output: number
  cacheRead?: number
  cacheWrite?: number
}

/** Dollars for one request at `rate`, applying the long-prompt rate where it has one. */
export function costOf(rate: ModelRate, tokens: TokenCounts): number {
  const cacheRead = tokens.cacheRead ?? 0
  const cacheWrite = tokens.cacheWrite ?? 0
  const prompt = tokens.input + cacheRead + cacheWrite
  const long = rate.longPrompt && prompt > rate.longPrompt.promptTokens ? rate.longPrompt : null
  const input = long?.input ?? rate.input
  const output = long?.output ?? rate.output
  return (
    (tokens.input * input +
      cacheRead * input * rate.cacheRead +
      cacheWrite * input * rate.cacheWrite +
      tokens.output * output) /
    1_000_000
  )
}

/** What the model reported it used, and what that cost — null when unpriced. */
export interface Usage {
  /** Uncached input tokens. */
  inputTokens: number
  outputTokens: number
  /** Input tokens read from the prompt cache. */
  cachedTokens: number
  /** Input tokens written to the prompt cache. */
  cacheWriteTokens: number
  costUsd: number | null
}
