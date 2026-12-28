"use client"

import { useRef, useState } from "react"
import { CheckIcon, PlusIcon, Trash2Icon, WandSparklesIcon } from "lucide-react"

import { schemaToFields } from "@/lib/inventory/schema-builder"
import type { VariantType } from "@/lib/inventory/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BarcodeInput } from "./scanner/barcode-input"
import { SchemaFields } from "./schema-fields"
import { SelectField } from "./select-field"

/** Splits "S, M, L" (or one per line) into trimmed, de-duplicated labels. */
export const parseSizes = (text: string) => {
  const out: string[] = []
  for (const raw of text.split(/[,\n]/)) {
    const t = raw.trim()
    if (t && !out.includes(t)) out.push(t)
  }
  return out
}

/**
 * Columns of a size row from `sm` up. Below that the row stacks into two
 * columns of captioned fields: six inputs across a 390px screen leaves each
 * about 40px wide, which is not a field anybody can type a price into.
 */
const gridCols = (withStock?: boolean) =>
  withStock
    ? "sm:grid-cols-[minmax(4rem,0.8fr)_1fr_1fr_1fr_1fr_0.8fr_auto]"
    : "sm:grid-cols-[minmax(4rem,0.8fr)_1fr_1fr_1fr_1fr_auto]"

/**
 * One field of a size row. Its caption shows only on phones, where the header
 * row that names the columns is hidden; from `sm` up the label dissolves
 * (`contents`) so the input itself lands in the grid.
 */
function Field({
  caption,
  children,
  className,
}: {
  caption: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={`grid gap-1 text-[11px] text-muted-foreground sm:contents ${className ?? ""}`}>
      <span className="sm:hidden">{caption}</span>
      {children}
    </label>
  )
}

function SizeRow({
  prefix,
  i,
  label,
  disabled,
  withStock,
  onRemove,
}: {
  prefix: string
  i: number
  label: string
  disabled?: boolean
  withStock?: boolean
  onRemove?: () => void
}) {
  return (
    <div
      className={`grid grid-cols-2 ${gridCols(withStock)} items-start gap-2 px-3 py-2.5 sm:items-center sm:py-1.5`}
    >
      <span className="col-span-2 truncate text-sm font-medium sm:col-span-1">{label}</span>
      <input type="hidden" name={`${prefix}[sizes][${i}][label]`} value={label} />
      <Field caption="Cost price">
        <Input name={`${prefix}[sizes][${i}][cost_price]`} placeholder="—" inputMode="decimal" disabled={disabled} aria-label={`${label} cost price`} className="h-8" />
      </Field>
      <Field caption="Sell price">
        <Input name={`${prefix}[sizes][${i}][sell_price]`} placeholder="—" inputMode="decimal" disabled={disabled} aria-label={`${label} sell price`} className="h-8" />
      </Field>
      <Field caption="SKU">
        <Input name={`${prefix}[sizes][${i}][sku]`} placeholder="Optional" maxLength={128} disabled={disabled} aria-label={`${label} SKU`} className="h-8" />
      </Field>
      <Field caption="Barcode">
        <BarcodeInput name={`${prefix}[sizes][${i}][barcode]`} placeholder="Scan…" disabled={disabled} aria-label={`${label} barcode`} inputClassName="h-8" />
      </Field>
      {withStock ? (
        <Field caption="In stock">
          <Input name={`${prefix}[sizes][${i}][opening_stock]`} placeholder="0" inputMode="decimal" disabled={disabled} aria-label={`${label} opening stock`} className="h-8" />
        </Field>
      ) : null}
      {onRemove ? (
        <div className="col-span-2 flex justify-end sm:col-span-1 sm:block">
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${label}`} disabled={disabled} onClick={onRemove}>
            <Trash2Icon className="size-4" />
          </Button>
        </div>
      ) : (
        <span className="hidden w-8 sm:block" />
      )}
    </div>
  )
}

/** "Red / XL" -> "RED-XL": a readable SKU suggestion from the variant and size. */
const skuPart = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toUpperCase()
    .slice(0, 24)

/**
 * Fills every size row at once: one cost and sell price for all, and SKUs for
 * the rows that have none. Rows stay editable afterwards. The inputs are
 * uncontrolled, so this writes to them directly.
 */
function FillAll({
  box,
  variantName,
  disabled,
}: {
  box: React.RefObject<HTMLDivElement | null>
  variantName: () => string
  disabled?: boolean
}) {
  const [cost, setCost] = useState("")
  const [sell, setSell] = useState("")
  const inputs = (field: string) =>
    Array.from(box.current?.querySelectorAll<HTMLInputElement>(`input[name$="[${field}]"]`) ?? [])
  const apply = () => {
    if (cost.trim()) inputs("cost_price").forEach((el) => (el.value = cost.trim()))
    if (sell.trim()) inputs("sell_price").forEach((el) => (el.value = sell.trim()))
  }
  const fillSkus = () => {
    const base = skuPart(variantName())
    const labels = inputs("label")
    inputs("sku").forEach((el, i) => {
      if (el.value.trim()) return
      const label = labels[i]?.value ?? ""
      el.value = [base, label === "Default" ? "" : skuPart(label)].filter(Boolean).join("-")
    })
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Same for all:</span>
      <Input value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Cost" inputMode="decimal" disabled={disabled} aria-label="Cost price for all" className="h-7 w-20" />
      <Input value={sell} onChange={(e) => setSell(e.target.value)} placeholder="Sell" inputMode="decimal" disabled={disabled} aria-label="Sell price for all" className="h-7 w-20" />
      <Button type="button" variant="outline" size="sm" className="h-7 rounded-full" disabled={disabled || (!cost.trim() && !sell.trim())} onClick={apply}>
        Apply
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-7 rounded-full" disabled={disabled} onClick={fillSkus}>
        <WandSparklesIcon className="size-3.5" /> Fill empty SKUs
      </Button>
    </div>
  )
}

/**
 * One variant as the user builds it: name, its variant type, the type's
 * fields, and the sizes it comes in — each size with its own cost and sell
 * price. Posts everything under `prefix` (`variants[0]`, `variant`) so the
 * same server-side reader handles new products and added variants.
 */
export function VariantForm({
  prefix,
  variantTypes,
  disabled,
  title,
  withStock,
  onRemove,
}: {
  prefix: string
  variantTypes: VariantType[]
  disabled?: boolean
  title?: string
  /** New products only: adds an opening stock column to each size row. */
  withStock?: boolean
  onRemove?: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [typeId, setTypeId] = useState("")
  const [selected, setSelected] = useState<string[]>([])
  const [free, setFree] = useState<string[]>([])
  const [draft, setDraft] = useState("")
  const type = variantTypes.find((t) => t.id === typeId)
  // The axis field's values become the size rows, so it is not an input here.
  const fields = schemaToFields(type?.attribute_schema).filter((f) => f.key !== type?.axis_key)
  const axis = type?.axis_label ?? null
  const strict = !!axis && !type?.axis_free
  const single = !!type && !axis
  const uid = prefix.replace(/[^a-z0-9]/gi, "-")

  const toggle = (s: string) =>
    setSelected((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : type!.axis_values.filter((o) => o === s || cur.includes(o))))
  const addFree = () => {
    const labels = parseSizes(draft).filter((l) => !free.includes(l))
    if (labels.length) setFree((f) => [...f, ...labels])
    setDraft("")
  }

  const rows = single ? ["Default"] : strict ? selected : free
  const header = (
    <div className={`hidden ${gridCols(withStock)} items-center gap-2 border-b border-border/70 bg-secondary/40 px-3 py-1.5 text-xs text-muted-foreground sm:grid`}>
      <span>{axis ?? (single ? "Unit" : "Option")}</span>
      <span>Cost price</span>
      <span>Sell price</span>
      <span>SKU</span>
      <span>Barcode</span>
      {withStock ? <span>In stock</span> : null}
      <span className="w-8" />
    </div>
  )

  return (
    <div ref={box} className="grid gap-3 rounded-xl border border-border/70 bg-secondary/40 p-3">
      {title || onRemove ? (
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">{title}</span>
          {onRemove ? (
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove variant" disabled={disabled} onClick={onRemove}>
              <Trash2Icon className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-name`} className="text-xs text-muted-foreground">Variant name</Label>
          <Input id={`${uid}-name`} name={`${prefix}[name]`} placeholder="" maxLength={200} required disabled={disabled} className="h-8" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-type`} className="text-xs text-muted-foreground">Variant type</Label>
          <SelectField
            id={`${uid}-type`}
            name={`${prefix}[variant_type_id]`}
            value={typeId}
            onValueChange={(v) => {
              setTypeId(v)
              setSelected([])
              setFree([])
            }}
            disabled={disabled}
            options={[{ value: "", label: "Untyped" }, ...variantTypes.map((t) => ({ value: t.id, label: t.name }))]}
          />
        </div>
      </div>

      {fields.length ? (
        <SchemaFields key={typeId} name={`${prefix}[vattr]`} schema={type?.attribute_schema} omit={type?.axis_key ? [type.axis_key] : undefined} disabled={disabled} compact allowExtra={false} />
      ) : null}

      <div className="grid gap-2">
        {strict && type ? (
          <>
            <p className="text-xs text-muted-foreground">
              {axis} values this variant comes in — each has its own price. Leave a price empty to fill it in later.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {type.axis_values.map((s) => {
                const on = selected.includes(s)
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={disabled}
                    aria-pressed={on}
                    onClick={() => toggle(s)}
                    className={
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors " +
                      (on ? "border-brand bg-brand-soft text-brand" : "border-border/70 bg-card hover:border-brand hover:text-brand")
                    }
                  >
                    {on ? <CheckIcon className="size-3" /> : <PlusIcon className="size-3" />}
                    {s}
                  </button>
                )
              })}
              <button
                type="button"
                disabled={disabled}
                onClick={() => setSelected(selected.length === type.axis_values.length ? [] : type.axis_values)}
                className="ml-1 text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                {selected.length === type.axis_values.length ? "None" : "All"}
              </button>
            </div>
          </>
        ) : single ? (
          <p className="text-xs text-muted-foreground">Single unit — one stock line with its own price.</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              {axis
                ? `${axis} values this variant comes in — each has its own price and stock.`
                : "Options this variant comes in (sizes, capacities…), each priced and stocked on its own — or leave empty for a single unit."}
            </p>
            <div className="flex gap-2">
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    addFree()
                  }
                }}
                placeholder={axis ? `Add ${axis.toLowerCase()} values — e.g. 250 ml, 500 ml` : "Add options — e.g. S, M, L"}
                disabled={disabled}
                aria-label={axis ? `Add ${axis.toLowerCase()} values` : "Add options"}
                className="h-8"
              />
              <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={disabled || !draft.trim()} onClick={addFree}>
                <PlusIcon className="size-3.5" /> Add
              </Button>
            </div>
          </>
        )}

        {rows.length > 1 ? (
          <FillAll box={box} variantName={() => box.current?.querySelector<HTMLInputElement>(`input[name="${prefix}[name]"]`)?.value ?? ""} disabled={disabled} />
        ) : null}

        {rows.length ? (
          <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
            {header}
            <div className="divide-y divide-border/70">
              {rows.map((label, i) => (
                <SizeRow
                  key={label}
                  prefix={prefix}
                  i={i}
                  label={label}
                  disabled={disabled}
                  withStock={withStock}
                  onRemove={!strict && !single ? () => setFree((f) => f.filter((x) => x !== label)) : undefined}
                />
              ))}
            </div>
          </div>
        ) : axis ? (
          <p className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
            {strict ? `Pick at least one ${axis.toLowerCase()}.` : `Add at least one ${axis.toLowerCase()} value.`}
          </p>
        ) : null}
      </div>
    </div>
  )
}
