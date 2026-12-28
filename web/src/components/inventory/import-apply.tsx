"use client"

import { useMemo, useState } from "react"
import { CircleAlertIcon, CircleCheckIcon, DatabaseIcon, Loader2Icon, SearchCheckIcon, TriangleAlertIcon } from "lucide-react"

import type { ImportPlan } from "@/lib/inventory/import/plan"
import {
  toImportRequest,
  type ImportIssue,
  type ImportPreview,
  type ImportResult,
  type ProductPreview,
} from "@/lib/inventory/import/apply"
import { Button } from "@/components/ui/button"

/**
 * The last step of an Excel import: check the reviewed plan against what the
 * workspace already holds, then write it. A product whose code already exists
 * is updated rather than duplicated; stock on a size that already exists is
 * set to the sheet's figure, and on a new size it is added.
 */
export function ImportApply({ plan, fileName }: { plan: ImportPlan; fileName: string }) {
  // One id for this plan's preview, apply and any retry, so a retried apply
  // finds what the first one wrote instead of writing it again.
  const importId = useMemo(() => crypto.randomUUID(), [])
  const body = useMemo(() => toImportRequest(plan, importId, fileName), [plan, importId, fileName])

  const [busy, setBusy] = useState<"preview" | "apply" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  const call = async <T,>(step: "preview" | "apply"): Promise<T | null> => {
    setBusy(step)
    setError(null)
    try {
      const response = await fetch(`/api/inventory/import/${step}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        setError(data?.error ?? `The import service answered ${response.status}.`)
        return null
      }
      return data as T
    } catch (err) {
      setError(err instanceof Error ? err.message : "The request failed.")
      return null
    } finally {
      setBusy(null)
    }
  }

  const check = async () => {
    const data = await call<ImportPreview>("preview")
    if (data) setPreview(data)
  }

  const apply = async () => {
    const data = await call<ImportResult>("apply")
    if (data) setResult(data)
  }

  const valid = preview ? preview.summary.products.create + preview.summary.products.update : 0

  return (
    <div className="space-y-3 rounded-xl border border-border/70 bg-muted/30 p-4">
      {!result && (
        <p className="text-xs text-muted-foreground">
          Check the plan against your inventory first. Products whose code already exists are updated, not duplicated, and
          stock on an existing size is set to the sheet&apos;s figure. Nothing the sheet leaves out is removed.
        </p>
      )}

      {error && (
        <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          <CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
          {error}
        </p>
      )}

      {preview && !result && <PreviewSummary preview={preview} />}
      {result && <ResultSummary result={result} />}

      {!result && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={check} disabled={busy !== null}>
            {busy === "preview" ? <Loader2Icon className="size-4 animate-spin" /> : <SearchCheckIcon className="size-4" />}
            {preview ? "Check again" : "Check against inventory"}
          </Button>
          <Button size="sm" onClick={apply} disabled={busy !== null || !preview || valid === 0 || preview.errors.length > 0}>
            {busy === "apply" ? <Loader2Icon className="size-4 animate-spin" /> : <DatabaseIcon className="size-4" />}
            {preview && valid > 0 ? `Import ${valid} product${valid === 1 ? "" : "s"}` : "Import"}
          </Button>
        </div>
      )}
    </div>
  )
}

function PreviewSummary({ preview }: { preview: ImportPreview }) {
  const { summary } = preview
  const blocked = preview.products.filter((p) => p.errors.length)
  const warned = preview.products.filter((p) => !p.errors.length && p.warnings.length)
  const updates = preview.products.filter((p) => !p.errors.length && p.action === "update")

  return (
    <div className="space-y-3 text-xs">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
        <Count label="New products" value={summary.products.create} />
        <Count label="Products updated" value={summary.products.update} />
        <Count label="Products with problems" value={summary.products.invalid} tone={summary.products.invalid ? "error" : undefined} />
        <Count label="New sizes" value={summary.sizes.create} />
        <Count label="Sizes updated" value={summary.sizes.update} />
        <Count label="New categories" value={summary.categories_to_create} />
        <Count label="Stock added" value={summary.stock_lines.in} />
        <Count label="Stock counts set" value={summary.stock_lines.set} />
        <Count label="Barcodes added" value={summary.barcodes_added} />
      </ul>

      {preview.errors.length > 0 && (
        <IssueList title="The categories need fixing before anything can be imported" issues={preview.errors} tone="error" />
      )}
      {blocked.length > 0 && (
        <IssueList
          title={`${blocked.length} product${blocked.length === 1 ? " is" : "s are"} left out until fixed; the rest can still go in`}
          issues={blocked.flatMap((p) => p.errors)}
          tone="error"
        />
      )}
      {warned.length > 0 && <IssueList title="Worth a look" issues={warned.flatMap((p) => p.warnings)} tone="warn" />}
      {updates.length > 0 && <UpdateList products={updates} />}
    </div>
  )
}

function ResultSummary({ result }: { result: ImportResult }) {
  const { summary } = result
  const problems = result.products.filter((p) => p.status === "failed" || p.status === "invalid")
  return (
    <div className="space-y-3 text-xs">
      <p className="flex items-center gap-2 rounded-lg border border-brand/30 bg-brand-soft p-3 text-sm text-brand">
        <CircleCheckIcon className="size-4 shrink-0" />
        {summary.created} created, {summary.updated} updated
        {result.categories_created.length > 0 && `, ${result.categories_created.length} new categor${result.categories_created.length === 1 ? "y" : "ies"}`}
        .
      </p>
      {problems.length > 0 && (
        <IssueList
          title={`${problems.length} product${problems.length === 1 ? " was" : "s were"} not imported`}
          issues={problems.flatMap((p) => p.errors)}
          tone="error"
        />
      )}
    </div>
  )
}

function Count({ label, value, tone }: { label: string; value: number; tone?: "error" }) {
  return (
    <li className="flex items-baseline justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-medium tabular-nums ${tone === "error" ? "text-destructive" : ""}`}>{value.toLocaleString()}</span>
    </li>
  )
}

function IssueList({ title, issues, tone }: { title: string; issues: ImportIssue[]; tone: "error" | "warn" }) {
  const error = tone === "error"
  const Icon = error ? CircleAlertIcon : TriangleAlertIcon
  return (
    <section
      className={`space-y-1.5 rounded-lg border p-3 ${
        error ? "border-destructive/30 bg-destructive/5" : "border-amber-500/30 bg-amber-500/5"
      }`}
    >
      <h4 className={`flex items-center gap-2 font-medium ${error ? "text-destructive" : "text-amber-700 dark:text-amber-400"}`}>
        <Icon className="size-3.5 shrink-0" />
        {title}
      </h4>
      <ul className="space-y-0.5">
        {issues.slice(0, 40).map((issue, i) => (
          <li key={i}>
            <span className="font-medium">{issue.path}</span>
            <span className="text-muted-foreground"> — {issue.message}</span>
          </li>
        ))}
        {issues.length > 40 && <li className="text-muted-foreground">…and {issues.length - 40} more</li>}
      </ul>
    </section>
  )
}

function UpdateList({ products }: { products: ProductPreview[] }) {
  return (
    <section className="space-y-1.5">
      <h4 className="font-medium text-muted-foreground">Already in your inventory, so these are updated</h4>
      <ul className="space-y-0.5">
        {products.slice(0, 40).map((p) => {
          const sizes = p.variants.flatMap((v) => v.sizes)
          const fresh = sizes.filter((s) => s.action === "create").length
          const counts = sizes.reduce((n, s) => n + s.stock.filter((l) => l.action === "set").length, 0)
          return (
            <li key={p.index} className="flex items-baseline justify-between gap-2">
              <span className="truncate">
                {p.code && <span className="font-mono text-[10px] text-muted-foreground">{p.code} </span>}
                {p.name}
              </span>
              <span className="shrink-0 text-muted-foreground">
                {fresh > 0 ? `${fresh} new size${fresh === 1 ? "" : "s"}` : "no new sizes"}
                {counts > 0 && ` · ${counts} stock count${counts === 1 ? "" : "s"} set`}
              </span>
            </li>
          )
        })}
        {products.length > 40 && <li className="text-muted-foreground">…and {products.length - 40} more</li>}
      </ul>
    </section>
  )
}
