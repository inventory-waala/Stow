"use client"

import { useCallback, useMemo, useRef, useState } from "react"
import {
  ArrowLeftIcon,
  CircleAlertIcon,
  FileSpreadsheetIcon,
  Loader2Icon,
  SparklesIcon,
  TableIcon,
  UploadIcon,
} from "lucide-react"

import type { Location, VariantType } from "@/lib/inventory/types"
import type { ImportPlan } from "@/lib/inventory/import/plan"
import type { PlanProblem, PlanSummary } from "@/lib/inventory/import/check"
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
 * year — and only the user knows which one is the live stock list. So the file
 * is read in the browser, the sheets are listed with a preview, and nothing
 * leaves the tab until a sheet is picked and the send is confirmed.
 */

type Step = "file" | "sheet" | "confirm" | "parsing" | "review"

interface ParseResult {
  plan: ImportPlan
  problems: PlanProblem[]
  summary: PlanSummary
  usage: Usage
}

export function ExcelImportSheet({
  variantTypes,
  locations,
  model,
}: {
  variantTypes: VariantType[]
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
        // picked sheet and any plan: an import always starts from scratch.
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
      <ImportFlow key={session} variantTypes={variantTypes} locations={locations} model={model} />
    </FormSheet>
  )
}

function ImportFlow({ variantTypes, locations, model }: { variantTypes: VariantType[]; locations: Location[]; model: string }) {
  const [step, setStep] = useState<Step>("file")
  const [failure, setFailure] = useState<{ message: string; detail?: string } | null>(null)
  const [workbook, setWorkbook] = useState<LoadedWorkbook | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [progress, setProgress] = useState<{ status: string; thinking?: string; chars: number }>({ status: "", chars: 0 })
  const [result, setResult] = useState<ParseResult | null>(null)
  const abort = useRef<AbortController | null>(null)

  const sheet = workbook?.sheets.find((s) => s.name === picked) ?? null

  /** The chosen sheet's cells, recomputed only when the choice changes. */
  const grid = useMemo<Grid | null>(() => {
    if (!workbook || !picked) return null
    return extract(workbook.book.Sheets[picked])
  }, [workbook, picked])

  const onFile = useCallback(async (file: File) => {
    setFailure(null)
    setReading(true)
    try {
      const loaded = await readWorkbook(file)
      setWorkbook(loaded)
      // Pre-select when there is exactly one sheet with anything in it, but
      // still show the picker: the user confirms which sheet, always.
      const usable = loaded.sheets.filter((s) => !s.empty)
      setPicked(usable.length === 1 ? usable[0].name : null)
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

  const parse = useCallback(async () => {
    if (!workbook || !sheet || !grid) return
    const controller = new AbortController()
    abort.current = controller
    setFailure(null)
    setProgress({ status: "Sending the sheet…", chars: 0 })
    setStep("parsing")

    try {
      const response = await fetch("/api/inventory/import/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          fileName: workbook.fileName,
          sheetName: sheet.name,
          text: gridToText(grid),
          rowsSent: grid.rows.length,
          totalRows: grid.totalRows,
          truncated: grid.truncated,
        }),
      })

      if (!response.ok || !response.body) {
        const event = await response.json().catch(() => null)
        setFailure({ message: event?.message ?? `The import service answered ${response.status}.`, detail: event?.detail })
        setStep("confirm")
        return
      }

      // NDJSON: one event per line, so a partial chunk is held over.
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let done: ParseResult | null = null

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
            setProgress((p) => ({ ...p, status: String(event.message) }))
          } else if (event.type === "thinking") {
            setProgress((p) => ({ ...p, thinking: String(event.message) }))
          } else if (event.type === "progress") {
            setProgress((p) => ({ ...p, status: "Writing the plan…", chars: Number(event.chars) || 0 }))
          } else if (event.type === "error") {
            setFailure({ message: String(event.message), detail: event.detail ? String(event.detail) : undefined })
          } else if (event.type === "done") {
            done = event as unknown as ParseResult
          }
        }
      }

      if (done) {
        setResult(done)
        setStep("review")
      } else {
        setStep("confirm")
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setStep("confirm")
        return
      }
      setFailure({ message: "The import request failed.", detail: err instanceof Error ? err.message : undefined })
      setStep("confirm")
    } finally {
      abort.current = null
    }
  }, [workbook, sheet, grid])

  const wide = step === "review"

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
          {step === "sheet" && `${workbook?.fileName} — pick the sheet that holds the stock list.`}
          {step === "confirm" && "Check what is about to be sent."}
          {step === "parsing" && "Reading the sheet. This takes a minute or two on a long one."}
          {step === "review" && "The draft. Nothing has been written to your inventory yet."}
        </FormSheetDescription>

        {failure && <Failure {...failure} />}

        {step === "file" && <FilePicker onFile={onFile} reading={reading} />}

        {step === "sheet" && workbook && (
          <SheetPicker sheets={workbook.sheets} picked={picked} onPick={setPicked} />
        )}

        {step === "confirm" && sheet && grid && (
          <Confirmation
            sheet={sheet}
            grid={grid}
            fileName={workbook!.fileName}
            variantTypes={variantTypes}
            locations={locations}
            model={model}
          />
        )}

        {step === "parsing" && <Parsing progress={progress} />}

        {step === "review" && result && (
          <ImportReview
            plan={result.plan}
            problems={result.problems}
            summary={result.summary}
            usage={result.usage}
            fileName={workbook!.fileName}
            sheetName={sheet?.name ?? ""}
          />
        )}
      </FormSheetBody>

      <FormSheetFooter className="sm:justify-between">
        {step === "sheet" && (
          <>
            <Button variant="ghost" onClick={() => { setStep("file"); setWorkbook(null); setPicked(null) }}>
              <ArrowLeftIcon className="size-4" />
              Another file
            </Button>
            <Button disabled={!picked} onClick={() => setStep("confirm")}>
              Continue
            </Button>
          </>
        )}

        {step === "confirm" && (
          <>
            <Button variant="ghost" onClick={() => setStep("sheet")}>
              <ArrowLeftIcon className="size-4" />
              Pick another sheet
            </Button>
            <Button onClick={parse}>
              <SparklesIcon className="size-4" />
              Send to {PROVIDER_NAME}
            </Button>
          </>
        )}

        {step === "parsing" && (
          <Button variant="ghost" onClick={() => abort.current?.abort()}>
            Cancel
          </Button>
        )}

        {step === "review" && (
          <Button variant="ghost" onClick={() => { setStep("sheet"); setResult(null) }}>
            <ArrowLeftIcon className="size-4" />
            Try another sheet
          </Button>
        )}
      </FormSheetFooter>
    </FormSheetContent>
  )
}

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
  onPick,
}: {
  sheets: SheetSummary[]
  picked: string | null
  onPick: (name: string) => void
}) {
  const usable = sheets.filter((s) => !s.empty).length
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {sheets.length} sheet{sheets.length === 1 ? "" : "s"} in this workbook
        {usable !== sheets.length && `, ${sheets.length - usable} empty`}. One sheet is imported at a time.
      </p>

      <div role="radiogroup" aria-label="Sheet to import" className="space-y-2">
        {sheets.map((s) => {
          const selected = s.name === picked
          return (
            <button
              key={s.name}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={s.empty}
              onClick={() => onPick(s.name)}
              className={`w-full rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                selected ? "border-brand bg-brand-soft" : "border-border/70 bg-card hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-medium">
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
  sheet,
  grid,
  fileName,
  variantTypes,
  locations,
  model,
}: {
  sheet: SheetSummary
  grid: Grid
  fileName: string
  variantTypes: VariantType[]
  locations: Location[]
  model: string
}) {
  const text = useMemo(() => gridToText(grid), [grid])
  const inputTokens = estimateTokens(text) + 6000 // the instructions and catalogue ride along
  // The plan is roughly as long as the sheet it describes; this is a guide for
  // the person paying, not a quote.
  const outputTokens = Math.min(64000, grid.rows.length * 90)
  const rate = rateFor(model)
  const cost = rate ? costOf(rate, { input: inputTokens, output: outputTokens }) : null

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border border-border/70 bg-card p-4 text-sm">
        <dt className="text-muted-foreground">File</dt>
        <dd className="truncate font-medium">{fileName}</dd>
        <dt className="text-muted-foreground">Sheet</dt>
        <dd className="truncate font-medium">{sheet.name}</dd>
        <dt className="text-muted-foreground">Rows</dt>
        <dd className="font-medium">
          {grid.rows.length.toLocaleString()}
          {grid.truncated && <span className="text-muted-foreground"> of {grid.totalRows.toLocaleString()}</span>}
        </dd>
        <dt className="text-muted-foreground">Model</dt>
        <dd className="truncate font-mono text-xs">{model}</dd>
        <dt className="text-muted-foreground">{cost === null ? "Size" : "Rough cost"}</dt>
        <dd className="font-medium">
          {cost === null ? (
            <>
              {inputTokens.toLocaleString()} tokens in{" "}
              <span className="text-xs font-normal text-muted-foreground">(no published rate for this model)</span>
            </>
          ) : (
            <>
              ~${cost.toFixed(2)}{" "}
              <span className="text-xs font-normal text-muted-foreground">({inputTokens.toLocaleString()} tokens in)</span>
            </>
          )}
        </dd>
      </dl>

      {grid.truncated && (
        <Note tone="warn">
          This sheet has {grid.totalRows.toLocaleString()} rows and only the first {MAX_ROWS_PER_REQUEST.toLocaleString()} will be sent.
          Import the rest by splitting the sheet in your spreadsheet app.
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
        The cells of this sheet are sent to {PROVIDER_NAME}&apos;s API to be read. Nothing is written to your inventory — you get a
        draft back to review.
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

function Parsing({ progress }: { progress: { status: string; thinking?: string; chars: number } }) {
  return (
    <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Loader2Icon className="size-4 animate-spin text-brand" />
        {progress.status || "Working…"}
      </p>
      {progress.thinking && <p className="pl-6 text-xs text-muted-foreground italic">{progress.thinking}</p>}
      {progress.chars > 0 && (
        <p className="pl-6 text-xs text-muted-foreground">{(progress.chars / 1000).toFixed(1)}k characters of plan written</p>
      )}
    </div>
  )
}
