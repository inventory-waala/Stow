import OpenAI from "openai"
import { z } from "zod"
import { getSession } from "@/lib/auth/session"
import { describeError } from "@/lib/inventory/data"
import { inventoryApi } from "@/lib/inventory/inventory-service"
import { contextBlock, INSTRUCTIONS, sheetMessage } from "@/lib/inventory/import/prompt"
import { importPlanSchema, summarizePlan, validatePlan, type PlanContext } from "@/lib/inventory/import/plan"
import { DEFAULT_MODEL, rateFor, type Usage } from "@/lib/inventory/import/provider"

export const runtime = "nodejs"
export const maxDuration = 300

const MODEL = process.env.OPENAI_MODEL ?? DEFAULT_MODEL

const bodySchema = z.object({
  fileName: z.string().min(1).max(300),
  sheetName: z.string().min(1).max(300),
  /** The sheet as tab-separated rows, built in the browser. */
  text: z.string().min(1).max(4_000_000),
  rowsSent: z.number().int().nonnegative(),
  totalRows: z.number().int().nonnegative(),
  truncated: z.boolean(),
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

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return json(
      {
        type: "error",
        message: "No OpenAI API key configured.",
        detail: "Set OPENAI_API_KEY in web/.env.local and restart the dev server.",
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

  const client = new OpenAI({ apiKey })
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: Event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))

      try {
        send({ type: "status", message: `Reading ${body.rowsSent} rows of “${body.sheetName}”…` })

        const run = client.responses.stream({
          model: MODEL,
          instructions: `${INSTRUCTIONS}\n\n${contextBlock(ctx)}`,
          input: sheetMessage({
            fileName: body.fileName,
            sheetName: body.sheetName,
            text: body.text,
            rowsSent: body.rowsSent,
            totalRows: body.totalRows,
            truncated: body.truncated,
          }),
          max_output_tokens: 64000,
          reasoning: { effort: "high", summary: "auto" },
          text: { format: { type: "json_object" } },
        })

        let chars = 0
        let thinking = ""
        let lastSent = 0
        for await (const event of run) {
          if (event.type === "response.output_text.delta") {
            chars += event.delta.length
            if (chars - lastSent > 2000) {
              lastSent = chars
              send({ type: "progress", chars })
            }
          } else if (event.type === "response.reasoning_summary_text.delta") {
            thinking += event.delta
            const line = lastSentence(thinking)
            if (line) send({ type: "thinking", message: line })
          }
        }

        const final = await run.finalResponse()
        const usage = priceOf(final.usage)

        if (final.incomplete_details?.reason === "max_output_tokens") {
          send({
            type: "error",
            message: "The plan was longer than one response can hold.",
            detail: `Import this sheet in blocks of a few hundred rows instead of all ${body.totalRows} at once.`,
          })
          return
        }
        if (final.incomplete_details?.reason === "content_filter") {
          send({
            type: "error",
            message: "OpenAI's content filter stopped the response.",
            detail: "If the sheet is ordinary stock data this is a false positive — try a single block of rows.",
          })
          return
        }

        const parsed = parsePlan(final.output_text ?? "")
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
        send({ type: "error", ...describeOpenAiError(err) })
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

/** The last complete sentence of the reasoning summary, for the progress line. */
function lastSentence(thinking: string): string | null {
  const trimmed = thinking.trimEnd()
  const match = trimmed.match(/([^.!?\n]{12,200})[.!?]\s*$/)
  return match ? match[1].trim() : null
}

type ParseResult =
  | { ok: true; plan: z.infer<typeof importPlanSchema> }
  | { ok: false; message: string; detail?: string }

/**
 * JSON mode means the body should already be one object. The brace-trimming is
 * kept as a cheap safety net for a model or mode that wraps it anyway.
 */
function parsePlan(text: string): ParseResult {
  const start = text.indexOf("{")
  const end = text.lastIndexOf("}")
  if (start === -1 || end <= start) {
    return { ok: false, message: "The model did not return a plan.", detail: text.slice(0, 400) || undefined }
  }

  let raw: unknown
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch (err) {
    return {
      ok: false,
      message: "The model's plan was not valid JSON.",
      detail: err instanceof Error ? err.message : undefined,
    }
  }

  const result = importPlanSchema.safeParse(raw)
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ")
    return { ok: false, message: "The model's plan did not match the import format.", detail: issues }
  }
  return { ok: true, plan: result.data }
}

function priceOf(usage: OpenAI.Responses.ResponseUsage | undefined): Usage {
  const inputTokens = usage?.input_tokens ?? 0
  const outputTokens = usage?.output_tokens ?? 0
  const cachedTokens = usage?.input_tokens_details?.cached_tokens ?? 0
  const rate = rateFor(MODEL)
  if (!rate) return { inputTokens, outputTokens, cachedTokens, costUsd: null }
  // Cached input is billed at the read multiplier, the rest at full rate.
  const fresh = Math.max(0, inputTokens - cachedTokens)
  const costUsd =
    (fresh * rate.input + cachedTokens * rate.input * rate.cacheRead + outputTokens * rate.output) / 1_000_000
  return { inputTokens, outputTokens, cachedTokens, costUsd }
}

function describeOpenAiError(err: unknown): { message: string; detail?: string } {
  // A key with no credit fails as a 429, exactly like a rate limit, but
  // waiting will never fix it. The live response carries this as
  // `type: "insufficient_quota"` with `code: "credit_balance_exhausted"`, so
  // match both fields rather than either one alone.
  if (
    err instanceof OpenAI.APIError &&
    (err.type === "insufficient_quota" || err.code === "credit_balance_exhausted" || err.code === "insufficient_quota")
  ) {
    return {
      message: "That OpenAI key has no credit left.",
      detail: "Add credit at platform.openai.com/settings/organization/billing — API credit is prepaid and separate from a ChatGPT subscription.",
    }
  }
  if (err instanceof OpenAI.AuthenticationError) {
    return { message: "The OpenAI API key was rejected.", detail: "Check OPENAI_API_KEY in web/.env.local." }
  }
  if (err instanceof OpenAI.RateLimitError) {
    return { message: "OpenAI is rate-limiting this key.", detail: "A long sheet can exceed a new key's per-minute token limit. Wait a moment, or import fewer rows at a time." }
  }
  if (err instanceof OpenAI.NotFoundError) {
    return { message: `This key cannot reach the model “${MODEL}”.`, detail: "Set OPENAI_MODEL in web/.env.local to one your account has access to." }
  }
  if (err instanceof OpenAI.BadRequestError) {
    return { message: "OpenAI rejected the request.", detail: err.message }
  }
  if (err instanceof OpenAI.APIConnectionError) {
    return { message: "Could not reach OpenAI.", detail: "Check this machine's network connection." }
  }
  if (err instanceof OpenAI.APIError) {
    return { message: `OpenAI returned an error (${err.status ?? "unknown"}).`, detail: err.message }
  }
  return { message: "Parsing that sheet failed.", detail: err instanceof Error ? err.message : undefined }
}
