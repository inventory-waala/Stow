import Anthropic from "@anthropic-ai/sdk"
import { z } from "zod"
import { getSession } from "@/lib/auth/session"
import { describeError } from "@/lib/inventory/data"
import { inventoryApi } from "@/lib/inventory/inventory-service"
import { contextBlock, INSTRUCTIONS, sheetMessage } from "@/lib/inventory/import/prompt"
import { summarizePlan, validatePlan, type PlanContext } from "@/lib/inventory/import/check"
import { importPlanSchema } from "@/lib/inventory/import/plan"
import { configuredModel, costOf, rateFor, type Usage } from "@/lib/inventory/import/provider"

export const runtime = "nodejs"
export const maxDuration = 300

const MODEL = configuredModel()

/**
 * Plans run long: a few thousand rows is tens of thousands of output tokens.
 * Streaming keeps the request from timing out and drives the progress line.
 */
const MAX_TOKENS = 64000

/**
 * Models that take `fallbacks: "default"`: if a safety classifier declines
 * the sheet (a false positive on ordinary stock data is possible), the API
 * re-runs the same request on a fallback model inside the same call.
 */
const FALLBACK_MODELS = /^claude-(opus-5|opus-5-5|opus-5-6|sonnet-5-5|sonnet-5-6|fable-5-1|fable-5-2)$/

const bodySchema = z.object({
  fileName: z.string().min(1).max(300),
  sheetName: z.string().min(1).max(300),
  /** The sheet as tab-separated rows, built in the browser. */
  text: z.string().min(1).max(4_000_000),
  rowsSent: z.number().int().nonnegative(),
  totalRows: z.number().int().nonnegative(),
  truncated: z.boolean(),
  /**
   * Which sheet of how many this is. Several sheets are imported as several
   * of these requests — one budget and one failure boundary each — and the
   * browser merges the plans. The model is told so it keeps codes spelled the
   * same way across sheets, which is what the merge joins on.
   */
  sheetIndex: z.number().int().nonnegative().optional(),
  sheetCount: z.number().int().positive().optional(),
  /**
   * What the person typed about their own file. It rides in the user message,
   * never in the cached system blocks: it varies per import, and the rules it
   * must not override are the ones that are cached.
   */
  notes: z.string().max(4000).optional(),
})

type Event =
  | { type: "status"; message: string }
  | { type: "progress"; chars: number }
  | { type: "thinking"; message: string }
  | { type: "done"; plan: unknown; problems: unknown; summary: unknown; usage: Usage }
  | { type: "error"; message: string; detail?: string }

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return json({ type: "error", message: "Your session has expired. Sign in again." }, 401)

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return json(
      {
        type: "error",
        message: "No Anthropic API key configured.",
        detail: "Set ANTHROPIC_API_KEY in web/.env.local and restart the dev server.",
      },
      500
    )
  }

  let body: z.infer<typeof bodySchema>
  try {
    body = bodySchema.parse(await request.json())
  } catch (err) {
    return json(
      { type: "error", message: "That request was malformed.", detail: err instanceof z.ZodError ? err.issues[0]?.message : undefined },
      400
    )
  }

  let ctx: PlanContext
  try {
    const [variantTypes, categories, locations] = await Promise.all([
      inventoryApi.variantTypes(session.accessToken),
      inventoryApi.categories(session.accessToken),
      inventoryApi.locations(session.accessToken),
    ])
    ctx = { variantTypes, categories, locations }
  } catch (err) {
    return json({ type: "error", message: describeError(err) }, 502)
  }

  // Reads ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) from the environment.
  const client = new Anthropic()
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: Event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      // Stop paying for tokens nobody will read when the person cancels.
      const abort = new AbortController()
      request.signal.addEventListener("abort", () => abort.abort())

      try {
        send({ type: "status", message: `Reading ${body.rowsSent} rows of “${body.sheetName}”…` })

        const run = client.beta.messages.stream(
          {
            model: MODEL,
            max_tokens: MAX_TOKENS,
            thinking: { type: "adaptive", display: "summarized" },
            output_config: { effort: "high" },
            // Both system blocks are cached: INSTRUCTIONS never changes, and the
            // catalogue context only changes when the workspace's types,
            // categories or locations do, so a second sheet reads both from cache.
            system: [
              { type: "text", text: INSTRUCTIONS, cache_control: { type: "ephemeral" } },
              { type: "text", text: contextBlock(ctx), cache_control: { type: "ephemeral" } },
            ],
            messages: [
              {
                role: "user",
                content: sheetMessage({
                  fileName: body.fileName,
                  sheetName: body.sheetName,
                  text: body.text,
                  rowsSent: body.rowsSent,
                  totalRows: body.totalRows,
                  truncated: body.truncated,
                  sheetIndex: body.sheetIndex,
                  sheetCount: body.sheetCount,
                  notes: body.notes,
                }),
              },
            ],
            ...(FALLBACK_MODELS.test(MODEL)
              ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
              : {}),
          },
          { signal: abort.signal }
        )

        let chars = 0
        let thinking = ""
        let lastSent = 0
        for await (const event of run) {
          if (event.type !== "content_block_delta") continue
          if (event.delta.type === "text_delta") {
            chars += event.delta.text.length
            if (chars - lastSent > 2000) {
              lastSent = chars
              send({ type: "progress", chars })
            }
          } else if (event.delta.type === "thinking_delta") {
            thinking += event.delta.thinking
            const line = lastSentence(thinking)
            if (line) send({ type: "thinking", message: line })
          }
        }

        const final = await run.finalMessage()
        const usage = priceOf(final.usage)

        if (final.stop_reason === "max_tokens") {
          send({
            type: "error",
            message: "The plan was longer than one response can hold.",
            detail: `Import this sheet in blocks of a few hundred rows instead of all ${body.totalRows} at once.`,
          })
          return
        }
        if (final.stop_reason === "refusal") {
          send({
            type: "error",
            message: "Claude declined to read this sheet.",
            detail: "If the sheet is ordinary stock data this is a false positive — try a single block of rows.",
          })
          return
        }

        const text = final.content
          .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === "text")
          .map((block) => block.text)
          .join("")
        const parsed = parsePlan(text)
        if (!parsed.ok) {
          send({ type: "error", message: parsed.message, detail: parsed.detail })
          return
        }

        send({
          type: "done",
          plan: parsed.plan,
          problems: validatePlan(parsed.plan, ctx),
          summary: summarizePlan(parsed.plan),
          usage,
        })
      } catch (err) {
        if (!abort.signal.aborted) send({ type: "error", ...describeAnthropicError(err) })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      // Keeps a proxy from buffering the whole response and defeating streaming.
      "X-Accel-Buffering": "no",
    },
  })
}

function json(event: Event, status: number) {
  return new Response(JSON.stringify(event), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}

/** The last complete sentence of the thinking summary, for the progress line. */
function lastSentence(thinking: string): string | null {
  const trimmed = thinking.trimEnd()
  const match = trimmed.match(/([^.!?\n]{12,200})[.!?]\s*$/)
  return match ? match[1].trim() : null
}

type ParseResult =
  | { ok: true; plan: z.infer<typeof importPlanSchema> }
  | { ok: false; message: string; detail?: string }

/**
 * The prompt asks for one JSON object and nothing else. The brace-trimming is
 * a cheap safety net for a reply that wraps it in a fence or a sentence anyway.
 */
function parsePlan(text: string): ParseResult {
  const start = text.indexOf("{")
  const end = text.lastIndexOf("}")
  if (start === -1 || end <= start) {
    return { ok: false, message: "Claude did not return a plan.", detail: text.slice(0, 400) || undefined }
  }

  let raw: unknown
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch (err) {
    return {
      ok: false,
      message: "Claude's plan was not valid JSON.",
      detail: err instanceof Error ? err.message : undefined,
    }
  }

  const result = importPlanSchema.safeParse(raw)
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ")
    return { ok: false, message: "Claude's plan did not match the import format.", detail: issues }
  }
  return { ok: true, plan: result.data }
}

function priceOf(usage: Anthropic.Beta.BetaUsage | undefined): Usage {
  const inputTokens = usage?.input_tokens ?? 0
  const outputTokens = usage?.output_tokens ?? 0
  const cachedTokens = usage?.cache_read_input_tokens ?? 0
  const cacheWriteTokens = usage?.cache_creation_input_tokens ?? 0
  const rate = rateFor(MODEL)
  // A fallback model bills at its own rates, which this table can't see per
  // turn, so the figure stays an estimate at the configured model's price.
  if (!rate) return { inputTokens, outputTokens, cachedTokens, cacheWriteTokens, costUsd: null }
  // input_tokens excludes cache reads and writes; each is billed at its own multiplier.
  const costUsd = costOf(rate, {
    input: inputTokens,
    output: outputTokens,
    cacheRead: cachedTokens,
    cacheWrite: cacheWriteTokens,
  })
  return { inputTokens, outputTokens, cachedTokens, cacheWriteTokens, costUsd }
}

function describeAnthropicError(err: unknown): { message: string; detail?: string } {
  if (err instanceof Anthropic.AuthenticationError) {
    return { message: "The Anthropic API key was rejected.", detail: "Check ANTHROPIC_API_KEY in web/.env.local." }
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return { message: "This API key is not allowed to use that model.", detail: err.message }
  }
  if (err instanceof Anthropic.NotFoundError) {
    return { message: `This key cannot reach the model “${MODEL}”.`, detail: "Set ANTHROPIC_MODEL in web/.env.local to one your account can use." }
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { message: "Anthropic is rate-limiting this key.", detail: "A long sheet can exceed a new key's per-minute token limit. Wait a moment, or import fewer rows at a time." }
  }
  if (err instanceof Anthropic.BadRequestError) {
    // Also how an exhausted credit balance arrives; the message says which.
    return { message: "Anthropic rejected the request.", detail: err.message }
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { message: "Could not reach Anthropic.", detail: "Check this machine's network connection." }
  }
  if (err instanceof Anthropic.APIError) {
    return {
      message: `Anthropic returned an error (${err.status ?? "unknown"}).`,
      detail: err.status === 529 ? "The API is busy right now. Try again in a minute." : err.message,
    }
  }
  return { message: "Parsing that sheet failed.", detail: err instanceof Error ? err.message : undefined }
}
