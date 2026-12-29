"use client"

import { useState } from "react"
import { CircleAlertIcon, CircleCheckIcon, DownloadIcon, HelpCircleIcon, LayersIcon, TriangleAlertIcon } from "lucide-react"

import type { ImportPlan } from "@/lib/inventory/import/plan"
import type { PlanProblem, PlanSummary } from "@/lib/inventory/import/check"
import type { Usage } from "@/lib/inventory/import/provider"
import { Button } from "@/components/ui/button"
import { ImportApply } from "./import-apply"

/**
 * The drafted plan, laid out for a person deciding whether to trust it.
 * Problems come before the catalogue, because a reviewer needs to know what is
 * wrong before reading 300 products; the worklist of rows the model would not
 * guess at comes last but is never hidden.
 *
 * With several sheets merged into one plan, two more things have to be
 * visible before anyone trusts it: which sheet each product came from, and
 * which sheets did not make it in at all. A product that silently absorbed a
 * second sheet's rows is the merge's most expensive mistake, so every one of
 * them is listed.
 */

export function ImportReview({
  plan,
  problems,
  summary,
  usage,
  fileName,
  sheets,
  failures = [],
}: {
  plan: ImportPlan
  problems: PlanProblem[]
  summary: PlanSummary
  usage: Usage
  fileName: string
  /** The sheets this plan was actually built from, in reading order. */
  sheets: string[]
  /** Sheets that were picked but could not be read. */
  failures?: Array<{ sheet: string; message: string; detail?: string }>
}) {
  const errors = problems.filter((p) => p.level === "error")
  const warnings = problems.filter((p) => p.level === "warning")

  // Which sheets each product was built from. A product listed under more
  // than one is a merge the reviewer should agree with.
  const perSheet = new Map<string, number>(sheets.map((s) => [s, 0]))
  const joined: Array<{ name: string; code?: string; sheets: string[] }> = []
  for (const product of plan.products) {
    const from = product.metadata?.source_sheets ?? sheets.slice(0, 1)
    for (const sheet of from) perSheet.set(sheet, (perSheet.get(sheet) ?? 0) + 1)
    if (from.length > 1) joined.push({ name: product.name, code: product.code ?? undefined, sheets: from })
  }

  const download = () => {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    const label = sheets.length === 1 ? sheets[0] : `${sheets.length}-sheets`
    a.download = `${fileName.replace(/\.[^.]+$/, "")}-${label}-plan.json`.replace(/[^\w.-]+/g, "-")
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Products" value={summary.products} />
        <Stat label="Variants" value={summary.variants} />
        <Stat label="Sizes" value={summary.sizes} />
        <Stat label="Units of stock" value={summary.units} />
      </div>

      <p className="text-xs text-muted-foreground">
        {summary.barcodes} barcode{summary.barcodes === 1 ? "" : "s"} · {summary.stockLines} stock line
        {summary.stockLines === 1 ? "" : "s"} · {summary.newCategories} new categor
        {summary.newCategories === 1 ? "y" : "ies"} ·{" "}
        {usage.costUsd === null ? "" : `cost $${usage.costUsd.toFixed(3)} `}(
        {usage.inputTokens.toLocaleString()} tokens in, {usage.outputTokens.toLocaleString()} out
        {usage.cachedTokens > 0 && `, ${usage.cachedTokens.toLocaleString()} cached`})
      </p>

      {failures.length > 0 && (
        <section className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
          <h3 className="flex items-center gap-2 text-sm font-medium text-destructive">
            <CircleAlertIcon className="size-4 shrink-0" />
            {failures.length} sheet{failures.length === 1 ? "" : "s"} could not be read and {failures.length === 1 ? "is" : "are"} not
            in this draft
          </h3>
          <ul className="space-y-1 text-xs">
            {failures.map((f) => (
              <li key={f.sheet}>
                <span className="font-medium">{f.sheet}</span>
                <span className="text-muted-foreground"> — {f.message}</span>
                {f.detail && <span className="text-muted-foreground opacity-80"> {f.detail}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {sheets.length > 1 && (
        <Section title={`Merged from ${sheets.length} sheets`}>
          <ul className="space-y-1 text-xs">
            {[...perSheet.entries()].map(([sheet, count]) => (
              <li key={sheet} className="flex items-baseline justify-between gap-2 rounded-lg border border-border/70 bg-card px-2.5 py-1.5">
                <span className="truncate font-medium">{sheet}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {count.toLocaleString()} product{count === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
          {joined.length > 0 && (
            <div className="mt-2 rounded-lg border border-border/70 bg-muted/30 p-2.5">
              <p className="flex items-center gap-1.5 text-xs font-medium">
                <LayersIcon className="size-3.5 shrink-0 text-muted-foreground" />
                {joined.length} product{joined.length === 1 ? " appears" : "s appear"} on more than one sheet and{" "}
                {joined.length === 1 ? "was" : "were"} merged into one
              </p>
              <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                {joined.slice(0, 20).map((p, i) => (
                  <li key={`${p.code ?? p.name}-${i}`} className="truncate">
                    {p.code && <span className="font-mono">{p.code} </span>}
                    {p.name} — {p.sheets.join(" + ")}
                  </li>
                ))}
                {joined.length > 20 && <li>…and {joined.length - 20} more</li>}
              </ul>
            </div>
          )}
        </Section>
      )}

      {errors.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg border border-brand/30 bg-brand-soft p-3 text-sm text-brand">
          <CircleCheckIcon className="size-4 shrink-0" />
          The plan is internally consistent and every reference resolves.
        </p>
      ) : (
        <ProblemList
          title={`${errors.length} problem${errors.length === 1 ? "" : "s"} would block the import`}
          problems={errors}
          tone="error"
        />
      )}

      {warnings.length > 0 && (
        <ProblemList title={`${warnings.length} thing${warnings.length === 1 ? "" : "s"} worth a look`} problems={warnings} tone="warn" />
      )}

      <Section title={`Catalogue (${summary.products})`}>
        <div className="space-y-1">
          {plan.products.map((product, i) => (
            <ProductRow key={`${product.code ?? product.name}-${i}`} product={product} />
          ))}
        </div>
      </Section>

      {(plan.needs_review ?? []).length > 0 && (
        <Section title={`Rows left for a human (${plan.needs_review!.length})`}>
          <ul className="space-y-2">
            {plan.needs_review!.map((item, i) => (
              <li key={i} className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                <p className="font-medium text-amber-700 dark:text-amber-400">
                  {/* With one sheet the row number stands alone; with several it needs the sheet to mean anything. */}
                  {item.rows?.length
                    ? `${item.sheet && sheets.length > 1 ? `${item.sheet}, row` : "Row"} ${item.rows.join(", ")}: `
                    : item.sheet && sheets.length > 1
                      ? `${item.sheet}: `
                      : ""}
                  {item.issue}
                </p>
                {item.question && (
                  <p className="mt-1 flex items-start gap-1.5 text-muted-foreground">
                    <HelpCircleIcon className="mt-0.5 size-3 shrink-0" />
                    {item.question}
                  </p>
                )}
                {item.raw && Object.keys(item.raw).length > 0 && (
                  <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                    {Object.entries(item.raw)
                      .map(([k, v]) => `${k}=${String(v)}`)
                      .join("  ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(plan.proposed_variant_types ?? []).length > 0 && (
        <Section title={`Suggested variant types (${plan.proposed_variant_types!.length})`}>
          <p className="mb-2 text-xs text-muted-foreground">
            These are suggestions only — nothing references them, and no variant type is created by an import.
          </p>
          <ul className="space-y-1 text-xs">
            {plan.proposed_variant_types!.map((type) => (
              <li key={type.key} className="rounded-lg border border-border/70 bg-card p-2">
                <span className="font-medium">{type.name}</span> <span className="text-muted-foreground">({type.key})</span>
                {type.axis_key && <span className="text-muted-foreground"> · splits stock by {type.axis_key}</span>}
                {type.description && <p className="mt-0.5 text-muted-foreground">{type.description}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {summary.pricingEntries > 0 && (
        <Section title={`Prices set aside for billing (${summary.pricingEntries})`}>
          <p className="text-xs text-muted-foreground">
            Rates and MRP found in the sheet are kept out of inventory and held with this plan, so billing can take them without
            anyone retyping the columns.
          </p>
        </Section>
      )}

      {(plan.notes ?? []).length > 0 && (
        <Section title="How the sheet was read">
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {plan.notes!.map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Import">
        <ImportApply plan={plan} fileName={fileName} />
        <Button variant="ghost" size="sm" onClick={download}>
          <DownloadIcon className="size-4" />
          Download plan.json
        </Button>
      </Section>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-3">
      <p className="text-lg font-semibold tabular-nums">{value.toLocaleString()}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

function ProblemList({ title, problems, tone }: { title: string; problems: PlanProblem[]; tone: "error" | "warn" }) {
  const error = tone === "error"
  const Icon = error ? CircleAlertIcon : TriangleAlertIcon
  return (
    <section
      className={`space-y-2 rounded-xl border p-3 ${
        error ? "border-destructive/30 bg-destructive/5" : "border-amber-500/30 bg-amber-500/5"
      }`}
    >
      <h3 className={`flex items-center gap-2 text-sm font-medium ${error ? "text-destructive" : "text-amber-700 dark:text-amber-400"}`}>
        <Icon className="size-4 shrink-0" />
        {title}
      </h3>
      <ul className="space-y-1 text-xs">
        {problems.slice(0, 40).map((problem, i) => (
          <li key={i}>
            <span className="font-medium">{problem.at}</span>
            <span className="text-muted-foreground"> — {problem.message}</span>
          </li>
        ))}
        {problems.length > 40 && <li className="text-muted-foreground">…and {problems.length - 40} more</li>}
      </ul>
    </section>
  )
}

function ProductRow({ product }: { product: ImportPlan["products"][number] }) {
  const [open, setOpen] = useState(false)
  const sizes = product.variants.reduce((n, v) => n + (v.sizes?.length || 1), 0)

  return (
    <div className="rounded-lg border border-border/70 bg-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 p-2.5 text-left text-sm hover:bg-muted/40"
      >
        <span className="flex min-w-0 items-baseline gap-2">
          {product.code && <span className="shrink-0 font-mono text-xs text-muted-foreground">{product.code}</span>}
          <span className="truncate font-medium">{product.name}</span>
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {product.variants.length} variant{product.variants.length === 1 ? "" : "s"} · {sizes} size{sizes === 1 ? "" : "s"}
        </span>
      </button>

      {open && (
        <div className="space-y-2 border-t border-border/60 p-2.5 text-xs">
          {product.category_slug && <p className="text-muted-foreground">Category: {product.category_slug}</p>}
          {product.attributes && Object.keys(product.attributes).length > 0 && (
            <p className="text-muted-foreground">
              {Object.entries(product.attributes)
                .map(([k, v]) => `${k}: ${String(v)}`)
                .join(" · ")}
            </p>
          )}
          {product.variants.map((variant, i) => (
            <div key={i} className="rounded-md bg-muted/40 p-2">
              <p className="font-medium">
                {variant.name}
                {variant.variant_type_key ? (
                  <span className="font-normal text-muted-foreground"> · {variant.variant_type_key}</span>
                ) : (
                  <span className="font-normal text-amber-700 dark:text-amber-400"> · untyped</span>
                )}
              </p>
              <ul className="mt-1 space-y-0.5">
                {(variant.sizes ?? [{ label: "Default" }]).map((size, j) => {
                  const units = (size.opening_stock ?? []).reduce((n, s) => n + (Number(s.quantity) || 0), 0)
                  return (
                    <li key={j} className="flex items-baseline justify-between gap-2 text-muted-foreground">
                      <span className="truncate">
                        {size.label || "Default"}
                        {size.sku && <span className="font-mono text-[10px]"> · {size.sku}</span>}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {units > 0 ? `${units.toLocaleString()} ${size.unit ?? "pcs"}` : "no stock"}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
