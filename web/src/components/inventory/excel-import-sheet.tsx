"use client"

import { useCallback, useMemo, useRef, useState } from "react"
import {
  ArrowLeftIcon,
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  FileSpreadsheetIcon,
  Loader2Icon,
  SparklesIcon,
  TableIcon,
  UploadIcon,
  XIcon,
} from "lucide-react"

import type { Category, Location, VariantType } from "@/lib/inventory/types"
import type { ImportPlan } from "@/lib/inventory/import/plan"
import {
  summarizePlan,
  validatePlan,
  type PlanContext,
  type PlanProblem,
  type PlanSummary,
} from "@/lib/inventory/import/check"
import { mergePlans, type SheetPlan } from "@/lib/inventory/import/merge"
import { costOf, PROVIDER_NAME, rateFor, type Usage } from "@/lib/inventory/import/provider"
import {
  estimateTokens,
  extract,
  gridToText,
  MAX_ROWS_PER_REQUEST,
  readWorkbook,
  WorkbookError,
  type Grid,
  type LoadedWorkbook,
  type SheetSummary,
} from "@/lib/inventory/import/workbook"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  FormSheet,
  FormSheetBody,
  FormSheetContent,
  FormSheetDescription,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetTrigger,
} from "@/components/shared/form-sheet"
import { ImportReview } from "./import-review"

/**
 * Bulk first-time inventory entry: the tenant already has their stock in a
 * spreadsheet, so a model reads it instead of someone retyping it.
 *
 * A workbook usually holds several sheets — one per season, per category, per
 * godown — and the stock list is often spread across more than one of them.
 * So the file is read in the browser, the sheets are listed with a preview,
 * and the user ticks every sheet that holds stock. Nothing leaves the tab
 * until that choice is confirmed.
 *
 * Each picked sheet is then read in its own request: one timeout budget and
 * one failure boundary each, so a long workbook cannot run out of time
 * halfway and a sheet the model chokes on does not cost you the others. The
 * plans are merged here (see `import/merge.ts`) and the merged whole is
 * re-checked before review, which is what catches an SKU reused across two
 * sheets.
 */

type Step = "file" | "sheet" | "confirm" | "parsing" | "review"

/** Matches the `notes` cap on the parse route. */
const NOTES_MAX = 4000

type RunStatus = "queued" | "reading" | "done" | "failed" | "skipped"

interface SheetRun {
  sheet: string
  status: RunStatus
  /** Set once the sheet is read, for the per-sheet line in the progress list. */
  rows?: number
  error?: string
}

interface ParseResult {
  plan: ImportPlan
  problems: PlanProblem[]
  summary: PlanSummary
  usage: Usage
  sheets: string[]
  failures: Array<{ sheet: string; message: string; detail?: string }>
}

export function ExcelImportSheet({
  variantTypes,
  categories,
  locations,
  model,
}: {
  variantTypes: VariantType[]
  categories: Category[]
  locations: Location[]
  /** Resolved server-side, so the confirm step quotes the model actually in use. */
  model: string
}) {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(0)

  return (
    <FormSheet
      open={open}
      onOpenChange={(next) => {
        // Remounting the flow on each open clears the previous workbook, the
        // picked sheets and any plan: an import always starts from scratch.
        if (next) setSession((n) => n + 1)
        setOpen(next)
      }}
    >
      <FormSheetTrigger
        render={
          <Button variant="outline" className="rounded-full px-4">
            <FileSpreadsheetIcon className="size-4" strokeWidth={2} />
            Import from Excel
          </Button>
        }
      />
      <ImportFlow
        key={session}
        variantTypes={variantTypes}
        categories={categories}
        locations={locations}
        model={model}
      />
    </FormSheet>
  )
}

function ImportFlow({
  variantTypes,
  categories,
  locations,
  model,
}: {
  variantTypes: VariantType[]
  categories: Category[]
  locations: Location[]
  model: string
}) {
  const [step, setStep] = useState<Step>("file")
  const [failure, setFailure] = useState<{ message: string; detail?: string } | null>(null)
  const [workbook, setWorkbook] = useState<LoadedWorkbook | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [notes, setNotes] = useState("")
  const [reading, setReading] = useState(false)
  const [runs, setRuns] = useState<SheetRun[]>([])
  const [progress, setProgress] = useState<{ status: string; thinking?: string; chars: number }>({ status: "", chars: 0 })
  const [result, setResult] = useState<ParseResult | null>(null)
  const abort = useRef<AbortController | null>(null)

  /** The tenant's catalogue, for re-checking the merged plan in the browser. */
  const ctx = useMemo<PlanContext>(() => ({ variantTypes, categories, locations }), [variantTypes, categories, locations])

  /**
   * The picked sheets in workbook order with their cells, recomputed only
   * when the choice changes. Workbook order rather than click order so the
   * first sheet of the file wins a merge conflict, which is what a person
   * reading left to right expects.
   */
  const chosen = useMemo<Array<{ sheet: SheetSummary; grid: Grid }>>(() => {
    if (!workbook || !picked.length) return []
    return workbook.sheets
      .filter((s) => picked.includes(s.name))
      .map((sheet) => ({ sheet, grid: extract(workbook.book.Sheets[sheet.name]) }))
  }, [workbook, picked])

  const onFile = useCallback(async (file: File) => {
    setFailure(null)
    setReading(true)
    try {
      const loaded = await readWorkbook(file)
      setWorkbook(loaded)
      // Pre-tick when there is exactly one sheet with anything in it, but
      // still show the picker: the user confirms which sheets, always.
      const usable = loaded.sheets.filter((s) => !s.empty)
      setPicked(usable.length === 1 ? [usable[0].name] : [])
      setStep("sheet")
    } catch (err) {
      setFailure({
        message: err instanceof WorkbookError ? err.message : "That file could not be read.",
        detail: err instanceof WorkbookError ? undefined : err instanceof Error ? err.message : undefined,
      })
    } finally {
      setReading(false)
    }
  }, [])

  const toggle = useCallback((name: string) => {
    setPicked((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]))
  }, [])

  const parse = useCallback(async () => {
    if (!workbook || !chosen.length) return
    const controller = new AbortController()
    abort.current = controller
    setFailure(null)
    setRuns(chosen.map(({ sheet, grid }) => ({ sheet: sheet.name, status: "queued", rows: grid.rows.length })))
    setProgress({ status: "", chars: 0 })
    setStep("parsing")

    const mark = (sheet: string, patch: Partial<SheetRun>) =>
      setRuns((prev) => prev.map((run) => (run.sheet === sheet ? { ...run, ...patch } : run)))

    const plans: SheetPlan[] = []
    const usages: Usage[] = []
    const failures: ParseResult["failures"] = []

    for (const [index, { sheet, grid }] of chosen.entries()) {
      if (controller.signal.aborted) break
      mark(sheet.name, { status: "reading" })
      setProgress({ status: `Sending “${sheet.name}”…`, chars: 0 })

      const outcome = await parseSheet({
        signal: controller.signal,
        body: {
          fileName: workbook.fileName,
          sheetName: sheet.name,
          text: gridToText(grid),
          rowsSent: grid.rows.length,
          totalRows: grid.totalRows,
          truncated: grid.truncated,
          sheetIndex: index,
          sheetCount: chosen.length,
          notes: notes.trim() || undefined,
        },
        onProgress: (patch) => setProgress((p) => ({ ...p, ...patch })),
      })

      if (outcome.ok) {
        plans.push({ sheet: sheet.name, plan: outcome.plan })
        usages.push(outcome.usage)
        mark(sheet.name, { status: "done" })
      } else if (outcome.aborted) {
        mark(sheet.name, { status: "skipped" })
      } else {
        failures.push({ sheet: sheet.name, message: outcome.message, detail: outcome.detail })
        mark(sheet.name, { status: "failed", error: outcome.message })
      }
    }

    setRuns((prev) => prev.map((run) => (run.status === "queued" ? { ...run, status: "skipped" } : run)))
    abort.current = null

    // Nothing usable came back: stay on confirm with the reason, so the
    // choice of sheets is still there to adjust.
    if (!plans.length) {
      setFailure(
        failures[0]
          ? { message: failures.length === 1 ? failures[0].message : `None of the ${failures.length} sheets could be read.`, detail: failures[0].detail }
          : null
      )
      setStep("confirm")
      return
    }

    // A cancelled run still shows what it already paid for, rather than
    // throwing away sheets that finished.
    const merged = mergePlans(plans)
    setResult({
      plan: merged.plan,
      problems: [...merged.problems, ...validatePlan(merged.plan, ctx)],
      summary: summarizePlan(merged.plan),
      usage: totalUsage(usages),
      sheets: plans.map((p) => p.sheet),
      failures,
    })
    setStep("review")
  }, [workbook, chosen, ctx, notes])

  const wide = step === "review"
  const many = chosen.length > 1

  return (
    <FormSheetContent width={wide ? "3xl" : "xl"}>
      <FormSheetHeader
        title={
          <span className="flex items-center gap-2">
            <SparklesIcon className="size-4 text-brand" />
            Import from Excel
          </span>
        }
      />

      <FormSheetBody>
        <FormSheetDescription>
          {step === "file" && "Your existing stock sheet is read and turned into a draft catalogue. You review it before anything is saved."}
          {step === "sheet" && `${workbook?.fileName} — tick every sheet that holds stock.`}
          {step === "confirm" && "Check what is about to be sent."}
          {step === "parsing" &&
            (many
              ? "Reading the sheets, one at a time. This takes a minute or two each."
              : "Reading the sheet. This takes a minute or two on a long one.")}
          {step === "review" && "The draft. Nothing has been written to your inventory yet."}
        </FormSheetDescription>

        {failure && <Failure {...failure} />}

        {step === "file" && <FilePicker onFile={onFile} reading={reading} />}

        {step === "sheet" && workbook && (
          <SheetPicker sheets={workbook.sheets} picked={picked} onToggle={toggle} onSet={setPicked} />
        )}

        {step === "confirm" && chosen.length > 0 && (
          <Confirmation
            chosen={chosen}
            fileName={workbook!.fileName}
            variantTypes={variantTypes}
            locations={locations}
            model={model}
            notes={notes}
            onNotes={setNotes}
          />
        )}

        {step === "parsing" && <Parsing runs={runs} progress={progress} />}

        {step === "review" && result && (
          <ImportReview
            plan={result.plan}
            problems={result.problems}
            summary={result.summary}
            usage={result.usage}
            fileName={workbook!.fileName}
            sheets={result.sheets}
            failures={result.failures}
          />
        )}
      </FormSheetBody>

      <FormSheetFooter className="sm:justify-between">
        {step === "sheet" && (
          <>
            <Button variant="ghost" onClick={() => { setStep("file"); setWorkbook(null); setPicked([]) }}>
              <ArrowLeftIcon className="size-4" />
              Another file
            </Button>
            <Button disabled={!picked.length} onClick={() => setStep("confirm")}>
              {picked.length > 1 ? `Continue with ${picked.length} sheets` : "Continue"}
            </Button>
          </>
        )}

        {step === "confirm" && (
          <>
            <Button variant="ghost" onClick={() => setStep("sheet")}>
              <ArrowLeftIcon className="size-4" />
              {many ? "Change the sheets" : "Pick another sheet"}
            </Button>
            <Button onClick={parse}>
              <SparklesIcon className="size-4" />
              Send to {PROVIDER_NAME}
            </Button>
          </>
        )}

        {step === "parsing" && (
          <Button variant="ghost" onClick={() => abort.current?.abort()}>
            {many ? "Stop after this sheet" : "Cancel"}
          </Button>
        )}

        {step === "review" && (
          <Button variant="ghost" onClick={() => { setStep("sheet"); setResult(null) }}>
            <ArrowLeftIcon className="size-4" />
            {many ? "Change the sheets" : "Try another sheet"}
          </Button>
        )}
      </FormSheetFooter>
    </FormSheetContent>
  )
}

// ── Reading one sheet ───────────────────────────────────────────────────

interface SheetBody {
  fileName: string
  sheetName: string
  text: string
  rowsSent: number
  totalRows: number
  truncated: boolean
  sheetIndex: number
  sheetCount: number
  notes?: string
}

type SheetOutcome =
  | { ok: true; plan: ImportPlan; usage: Usage }
  | { ok: false; aborted: true }
  | { ok: false; aborted?: false; message: string; detail?: string }

/**
 * One sheet, one request. The route streams NDJSON: status and progress lines
 * while the model writes, then one `done` carrying the plan.
 */
async function parseSheet({
  body,
  signal,
  onProgress,
}: {
  body: SheetBody
  signal: AbortSignal
  onProgress: (patch: { status?: string; thinking?: string; chars?: number }) => void
}): Promise<SheetOutcome> {
  try {
    const response = await fetch("/api/inventory/import/parse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify(body),
    })

    if (!response.ok || !response.body) {
      const event = await response.json().catch(() => null)
      return {
        ok: false,
        message: event?.message ?? `The import service answered ${response.status}.`,
        detail: event?.detail,
      }
    }

    // NDJSON: one event per line, so a partial chunk is held over.
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    let done: { plan: ImportPlan; usage: Usage } | null = null
    let error: { message: string; detail?: string } | null = null

    for (;;) {
      const { value, done: finished } = await reader.read()
      if (finished) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.trim()) continue
        let event: Record<string, unknown>
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        if (event.type === "status") {
          onProgress({ status: String(event.message) })
        } else if (event.type === "thinking") {
          onProgress({ thinking: String(event.message) })
        } else if (event.type === "progress") {
          onProgress({ status: "Writing the plan…", chars: Number(event.chars) || 0 })
        } else if (event.type === "error") {
          error = { message: String(event.message), detail: event.detail ? String(event.detail) : undefined }
        } else if (event.type === "done") {
          done = event as unknown as { plan: ImportPlan; usage: Usage }
        }
      }
    }

    if (done) return { ok: true, ...done }
    if (error) return { ok: false, ...error }
    return { ok: false, message: `Reading “${body.sheetName}” ended without a plan.` }
  } catch (err) {
    if (signal.aborted) return { ok: false, aborted: true }
    return { ok: false, message: `The request for “${body.sheetName}” failed.`, detail: err instanceof Error ? err.message : undefined }
  }
}

/** One bill for the run. A sheet with no published rate makes the total unpriced. */
function totalUsage(usages: Usage[]): Usage {
  return usages.reduce<Usage>(
    (total, u) => ({
      inputTokens: total.inputTokens + u.inputTokens,
      outputTokens: total.outputTokens + u.outputTokens,
      cachedTokens: total.cachedTokens + u.cachedTokens,
      cacheWriteTokens: total.cacheWriteTokens + u.cacheWriteTokens,
      costUsd: total.costUsd === null || u.costUsd === null ? null : total.costUsd + u.costUsd,
    }),
    { inputTokens: 0, outputTokens: 0, cachedTokens: 0, cacheWriteTokens: 0, costUsd: 0 }
  )
}

// ── Steps ───────────────────────────────────────────────────────────────

function Failure({ message, detail }: { message: string; detail?: string }) {
  return (
    <div role="alert" className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
      <p className="flex items-start gap-2 font-medium">
        <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
        {message}
      </p>
      {detail && <p className="pl-6 text-xs wrap-break-word opacity-80">{detail}</p>}
    </div>
  )
}

function FilePicker({ onFile, reading }: { onFile: (file: File) => void; reading: boolean }) {
  const [over, setOver] = useState(false)
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const file = e.dataTransfer.files?.[0]
        if (file) onFile(file)
      }}
      className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed p-8 text-center transition-colors ${
        over ? "border-brand bg-brand-soft" : "border-border bg-muted/30 hover:bg-muted/50"
      }`}
    >
      {reading ? <Loader2Icon className="size-6 animate-spin text-brand" /> : <UploadIcon className="size-6 text-muted-foreground" />}
      <span className="text-sm font-medium">{reading ? "Reading the workbook…" : "Drop your stock sheet here, or click to choose"}</span>
      <span className="text-xs text-muted-foreground">.xlsx, .xlsm, .xls or .csv — read in this browser, not uploaded yet</span>
      <input
        type="file"
        accept=".xlsx,.xlsm,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
        className="sr-only"
        disabled={reading}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ""
        }}
      />
    </label>
  )
}

function SheetPicker({
  sheets,
  picked,
  onToggle,
  onSet,
}: {
  sheets: SheetSummary[]
  picked: string[]
  onToggle: (name: string) => void
  onSet: (names: string[]) => void
}) {
  const usable = sheets.filter((s) => !s.empty)
  const allPicked = usable.length > 0 && usable.every((s) => picked.includes(s.name))

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {sheets.length} sheet{sheets.length === 1 ? "" : "s"} in this workbook
          {usable.length !== sheets.length && `, ${sheets.length - usable.length} empty`}. Each picked sheet is read separately
          and the results are merged.
        </p>
        {usable.length > 1 && (
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={() => onSet(allPicked ? [] : usable.map((s) => s.name))}
          >
            {allPicked ? "Clear" : "Select all"}
          </Button>
        )}
      </div>

      <div role="group" aria-label="Sheets to import" className="space-y-2">
        {sheets.map((s) => {
          const selected = picked.includes(s.name)
          return (
            <button
              key={s.name}
              type="button"
              role="checkbox"
              aria-checked={selected}
              disabled={s.empty}
              onClick={() => onToggle(s.name)}
              className={`w-full rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                selected ? "border-brand bg-brand-soft" : "border-border/70 bg-card hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-medium">
                  <span
                    aria-hidden
                    className={`flex size-4 shrink-0 items-center justify-center rounded border ${
                      selected ? "border-brand bg-brand text-brand-foreground" : "border-border bg-background"
                    }`}
                  >
                    {selected && <CheckIcon className="size-3" strokeWidth={3} />}
                  </span>
                  <TableIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{s.name}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {s.empty ? "empty" : `${s.rows.toLocaleString()} rows × ${s.cols} cols`}
                </span>
              </div>
              {!s.empty && s.preview.length > 0 && <Preview rows={s.preview} />}
            </button>
          )
        })}
      </div>

      {picked.length > 1 && (
        <Note tone="info">
          A product found on more than one of these sheets is merged into one, matched on its code — or on its name where the
          sheet has no code column. Where two sheets disagree, the sheet nearer the front of the workbook wins and you are told
          what was dropped.
        </Note>
      )}
    </div>
  )
}

/** First rows of a sheet, clipped — enough to recognise the right one. */
function Preview({ rows }: { rows: string[][] }) {
  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-border/60 bg-background/60">
      <table className="w-full table-fixed text-[11px]">
        <tbody>
          {rows.slice(0, 3).map((row, i) => (
            <tr key={i} className="border-b border-border/40 last:border-0">
              {row.slice(0, 6).map((cell, j) => (
                <td key={j} className="truncate px-2 py-1 text-muted-foreground">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Confirmation({
  chosen,
  fileName,
  variantTypes,
  locations,
  model,
  notes,
  onNotes,
}: {
  chosen: Array<{ sheet: SheetSummary; grid: Grid }>
  fileName: string
  variantTypes: VariantType[]
  locations: Location[]
  model: string
  notes: string
  onNotes: (value: string) => void
}) {
  const rate = rateFor(model)
  const quote = useMemo(() => {
    let inputTokens = 0
    let cost: number | null = rate ? 0 : null
    for (const [index, { grid }] of chosen.entries()) {
      const sheetTokens = estimateTokens(gridToText(grid))
      // The instructions and catalogue ride along with every request, but they
      // are cached: the first sheet pays to write them, the rest only to read.
      const overhead = 6000
      inputTokens += sheetTokens + overhead
      // The plan is roughly as long as the sheet it describes; this is a guide
      // for the person paying, not a quote.
      const output = Math.min(64000, grid.rows.length * 90)
      if (rate && cost !== null) {
        cost += costOf(rate, {
          input: sheetTokens,
          output,
          ...(index === 0 ? { cacheWrite: overhead } : { cacheRead: overhead }),
        })
      }
    }
    return { inputTokens, cost }
  }, [chosen, rate])

  const rows = chosen.reduce((n, { grid }) => n + grid.rows.length, 0)
  const truncated = chosen.filter(({ grid }) => grid.truncated)
  const many = chosen.length > 1

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border border-border/70 bg-card p-4 text-sm">
        <dt className="text-muted-foreground">File</dt>
        <dd className="truncate font-medium">{fileName}</dd>
        <dt className="text-muted-foreground">{many ? `Sheets (${chosen.length})` : "Sheet"}</dt>
        <dd className="min-w-0 font-medium">
          {many ? (
            <ul className="space-y-0.5">
              {chosen.map(({ sheet, grid }) => (
                <li key={sheet.name} className="flex items-baseline justify-between gap-2">
                  <span className="truncate">{sheet.name}</span>
                  <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
                    {grid.rows.length.toLocaleString()} rows
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="truncate">{chosen[0].sheet.name}</span>
          )}
        </dd>
        <dt className="text-muted-foreground">Rows</dt>
        <dd className="font-medium">{rows.toLocaleString()}</dd>
        <dt className="text-muted-foreground">Model</dt>
        <dd className="truncate font-mono text-xs">{model}</dd>
        <dt className="text-muted-foreground">{quote.cost === null ? "Size" : "Rough cost"}</dt>
        <dd className="font-medium">
          {quote.cost === null ? (
            <>
              {quote.inputTokens.toLocaleString()} tokens in{" "}
              <span className="text-xs font-normal text-muted-foreground">(no published rate for this model)</span>
            </>
          ) : (
            <>
              ~${quote.cost.toFixed(2)}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                ({quote.inputTokens.toLocaleString()} tokens in{many ? `, ${chosen.length} requests` : ""})
              </span>
            </>
          )}
        </dd>
      </dl>

      {/* Nobody knows the file like the person who keeps it. A line about
          what a column means, or which rows are junk, is worth more than any
          amount of guessing from the cells alone. */}
      <div className="grid gap-2">
        <Label htmlFor="import-notes">Anything we should know about {many ? "these sheets" : "this sheet"}?</Label>
        <Textarea
          id="import-notes"
          value={notes}
          onChange={(e) => onNotes(e.target.value)}
          maxLength={NOTES_MAX}
          rows={3}
          placeholder={'e.g. "RATE is the wholesale price, MRP is retail", "skip rows under the red TOTAL line", "QTY columns are pieces per size", "PCS/BOX is a pack size, not stock"'}
        />
        <p className="text-xs text-muted-foreground">
          Optional, and sent with {many ? "every sheet" : "the sheet"}. It guides how the columns are read — it cannot override
          the rules that keep prices out of inventory or stop values being invented.
          {notes.length > NOTES_MAX - 500 ? ` ${NOTES_MAX - notes.length} characters left.` : ""}
        </p>
      </div>

      {truncated.length > 0 && (
        <Note tone="warn">
          {truncated.length === 1
            ? `“${truncated[0].sheet.name}” has ${truncated[0].grid.totalRows.toLocaleString()} rows and only the first ${MAX_ROWS_PER_REQUEST.toLocaleString()} will be sent.`
            : `${truncated.length} of these sheets are longer than ${MAX_ROWS_PER_REQUEST.toLocaleString()} rows and will be cut off there: ${truncated
                .map((t) => `“${t.sheet.name}”`)
                .join(", ")}.`}{" "}
          Import the rest by splitting those sheets in your spreadsheet app.
        </Note>
      )}

      {many && (
        <Note tone="info">
          Each sheet is sent as its own request, one after another, so a sheet that fails does not cost you the rest. You can
          stop part-way and still review what came back.
        </Note>
      )}

      {locations.length === 0 && (
        <Note tone="warn">
          No stock locations are set up yet, so quantities cannot be placed anywhere. They will be listed for review instead of
          imported. Add a location first if you want opening stock.
        </Note>
      )}

      {variantTypes.length === 0 && (
        <Note tone="info">
          No variant types are defined, so every variant comes back untyped and the types your sheet needs will be suggested
          instead. You approve those separately.
        </Note>
      )}

      <Note tone="info">
        The cells of {many ? "these sheets are" : "this sheet are"} sent to {PROVIDER_NAME}&apos;s API to be read. Nothing is
        written to your inventory — you get a draft back to review.
      </Note>
    </div>
  )
}

function Note({ tone, children }: { tone: "info" | "warn"; children: React.ReactNode }) {
  return (
    <p
      className={`rounded-lg border p-3 text-xs ${
        tone === "warn"
          ? "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400"
          : "border-border/70 bg-muted/30 text-muted-foreground"
      }`}
    >
      {children}
    </p>
  )
}

function Parsing({ runs, progress }: { runs: SheetRun[]; progress: { status: string; thinking?: string; chars: number } }) {
  const done = runs.filter((r) => r.status === "done").length
  return (
    <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Loader2Icon className="size-4 animate-spin text-brand" />
        {progress.status || "Working…"}
        {runs.length > 1 && (
          <span className="ml-auto shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
            {done}/{runs.length} sheets
          </span>
        )}
      </p>
      {progress.thinking && <p className="pl-6 text-xs text-muted-foreground italic">{progress.thinking}</p>}
      {progress.chars > 0 && (
        <p className="pl-6 text-xs text-muted-foreground">{(progress.chars / 1000).toFixed(1)}k characters of plan written</p>
      )}

      {runs.length > 1 && (
        <ul className="space-y-1 border-t border-border/60 pt-3 text-xs">
          {runs.map((run) => (
            <li key={run.sheet} className="flex items-baseline gap-2">
              <RunIcon status={run.status} />
              <span className={`min-w-0 flex-1 truncate ${run.status === "skipped" ? "text-muted-foreground line-through" : ""}`}>
                {run.sheet}
              </span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {run.status === "failed" ? "failed" : run.status === "skipped" ? "not read" : `${(run.rows ?? 0).toLocaleString()} rows`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function RunIcon({ status }: { status: RunStatus }) {
  const className = "size-3.5 shrink-0 translate-y-0.5"
  if (status === "done") return <CircleCheckIcon className={`${className} text-brand`} />
  if (status === "failed") return <CircleAlertIcon className={`${className} text-destructive`} />
  if (status === "reading") return <Loader2Icon className={`${className} animate-spin text-brand`} />
  if (status === "skipped") return <XIcon className={`${className} text-muted-foreground`} />
  return <span aria-hidden className={`${className} rounded-full border border-border`} />
}
