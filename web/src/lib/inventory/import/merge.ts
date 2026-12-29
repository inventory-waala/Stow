import type { PlanProblem } from "./check"
import type { ImportPlan, PlanProduct, PlanSize, PlanVariant } from "./plan"

/**
 * Folding several sheets' plans into one.
 *
 * A workbook rarely splits cleanly: the same article shows up on the
 * "Summer" sheet and the "Stock" sheet, one sheet carries the codes and
 * another the quantities, and a tenant with two godowns keeps a sheet per
 * godown. Each sheet is read by the model on its own — one request, one
 * budget, one failure boundary — so nothing joins them up unless we do it
 * here, in the browser, before the plan is reviewed.
 *
 * The join is deliberately dumb and visible. Things are matched on the keys
 * the tenant can see (product code, variant name, size label, location code),
 * the first sheet's value wins every disagreement, and every disagreement is
 * reported as a problem rather than being quietly resolved. Guessing would
 * create the one thing an import must never create: a wrong row that looks
 * right.
 */

export interface SheetPlan {
  /** The sheet this plan was read from. */
  sheet: string
  plan: ImportPlan
}

export interface MergedPlan {
  plan: ImportPlan
  /**
   * What the merge had to decide. Always `warning`: a clash between two
   * sheets is the reviewer's call, not a reason to block the import.
   */
  problems: PlanProblem[]
}

type PlanBarcode = NonNullable<PlanProduct["barcodes"]>[number]
type PlanStock = NonNullable<PlanSize["opening_stock"]>[number]

interface SizeDraft {
  size: PlanSize
  sheet: string
  /** Opening stock keyed by location code: one count per place, per size. */
  stock: Map<string, { line: PlanStock; sheet: string }>
}

interface VariantDraft {
  variant: PlanVariant
  sheet: string
  sizes: Map<string, SizeDraft>
}

interface ProductDraft {
  product: PlanProduct
  /** Every sheet that contributed, in reading order. */
  sheets: string[]
  /** The article's codes, keyed by value so two sheets cannot double one up. */
  barcodes: Map<string, PlanBarcode>
  variants: Map<string, VariantDraft>
}

const key = (value: string | null | undefined) => (value ?? "").trim().toLowerCase()
const label = (value: string | null | undefined) => value?.trim() || "Default"

/** Same value, compared the way a person would: ignoring case and padding. */
const same = (a: unknown, b: unknown) =>
  typeof a === "string" && typeof b === "string" ? key(a) === key(b) : JSON.stringify(a) === JSON.stringify(b)

const isBlank = (value: unknown) => value === null || value === undefined || (typeof value === "string" && !value.trim())

/**
 * Merges several sheets' plans. One sheet in is still worth a pass: it stamps
 * the provenance fields the review reads, so a one-sheet import and a
 * five-sheet one are the same shape downstream.
 */
export function mergePlans(sources: SheetPlan[]): MergedPlan {
  const problems: PlanProblem[] = []
  const warn = (at: string, message: string) => problems.push({ at, level: "warning", message })

  const sheets = sources.map((s) => s.sheet)
  /**
   * The products themselves, in the order they were first seen. The maps
   * below are only indexes into this list, and one draft is reachable from
   * several keys — a product first met without a code is found again by the
   * code a later sheet gives it — so the output is built from here.
   */
  const order: ProductDraft[] = []
  const products = new Map<string, ProductDraft>()
  /** Lets a later sheet that dropped the code column still find the product. */
  const byName = new Map<string, ProductDraft>()

  const categories = new Map<string, NonNullable<ImportPlan["categories"]>[number]>()
  const proposedTypes = new Map<string, NonNullable<ImportPlan["proposed_variant_types"]>[number]>()
  const pricing: NonNullable<ImportPlan["pricing"]> = []
  const pricingSeen = new Map<string, { entry: (typeof pricing)[number]; sheet: string }>()
  const needsReview: NonNullable<ImportPlan["needs_review"]> = []
  const notes: string[] = []

  let rowsRead = 0
  let rowsSkipped = 0
  const files = new Set<string>()
  const many = sources.length > 1

  for (const { sheet, plan } of sources) {
    if (plan.source?.file) files.add(plan.source.file)
    rowsRead += plan.source?.rows_read ?? 0
    rowsSkipped += plan.source?.rows_skipped ?? 0

    for (const category of plan.categories ?? []) {
      const existing = categories.get(category.slug)
      if (!existing) {
        categories.set(category.slug, { ...category })
      } else if (!same(existing.name, category.name)) {
        warn(
          `categories "${category.slug}"`,
          `Called “${existing.name}” on one sheet and “${category.name}” on “${sheet}”; kept the first`
        )
      }
    }

    for (const type of plan.proposed_variant_types ?? []) {
      if (!proposedTypes.has(type.key)) proposedTypes.set(type.key, { ...type })
    }

    for (const product of plan.products) {
      mergeProduct({ product, sheet, order, products, byName, warn })
    }

    for (const entry of plan.pricing ?? []) {
      const identity = [key(entry.sku), key(entry.product_code), key(entry.variant_name), key(label(entry.size_label))].join("\u0000")
      const seen = pricingSeen.get(identity)
      const copy = {
        ...entry,
        metadata: { ...entry.metadata, source_sheets: [sheet] },
      }
      if (!seen) {
        pricing.push(copy)
        pricingSeen.set(identity, { entry: copy, sheet })
        continue
      }
      if (same(seen.entry.amounts, entry.amounts) && same(seen.entry.currency ?? null, entry.currency ?? null)) {
        // The same price twice is how an overlapping pair of sheets looks.
        // Record that it was seen on both and move on.
        seen.entry.metadata = {
          ...seen.entry.metadata,
          source_sheets: [...((seen.entry.metadata?.source_sheets as string[]) ?? []), sheet],
        }
        continue
      }
      // Two different prices for one size is billing's problem to settle, so
      // both are kept — but the reviewer is told, because otherwise it reads
      // as a duplicated row.
      pricing.push(copy)
      warn(
        `pricing "${entry.sku ?? [entry.product_code, entry.variant_name, entry.size_label].filter(Boolean).join(" / ")}"`,
        `Priced differently on “${seen.sheet}” and “${sheet}”; both are kept for billing to settle`
      )
    }

    for (const item of plan.needs_review ?? []) {
      needsReview.push({ ...item, sheet })
    }

    for (const note of plan.notes ?? []) {
      notes.push(many ? `${sheet}: ${note}` : note)
    }
  }

  const merged: ImportPlan = {
    version: "1",
    source: {
      file: files.size === 1 ? [...files][0] : undefined,
      sheet: sheets.join(", "),
      sheets,
      rows_read: rowsRead || undefined,
      rows_skipped: rowsSkipped || undefined,
    },
    categories: categories.size ? [...categories.values()] : undefined,
    proposed_variant_types: proposedTypes.size ? [...proposedTypes.values()] : undefined,
    products: order.map((draft) => ({
      ...draft.product,
      metadata: { ...draft.product.metadata, source_sheets: draft.sheets },
      barcodes: draft.barcodes.size ? [...draft.barcodes.values()] : undefined,
      variants: [...draft.variants.values()].map((v) => ({
        ...v.variant,
        sizes: [...v.sizes.values()].map((s) => ({
          ...s.size,
          opening_stock: s.stock.size ? [...s.stock.values()].map((x) => x.line) : undefined,
        })),
      })),
    })),
    pricing: pricing.length ? pricing : undefined,
    needs_review: needsReview.length ? needsReview : undefined,
    notes: notes.length ? notes : undefined,
  }

  return { plan: merged, problems }
}

function mergeProduct({
  product,
  sheet,
  order,
  products,
  byName,
  warn,
}: {
  product: PlanProduct
  sheet: string
  order: ProductDraft[]
  products: Map<string, ProductDraft>
  byName: Map<string, ProductDraft>
  warn: (at: string, message: string) => void
}) {
  const code = product.code?.trim()
  const codeId = code ? `code:${key(code)}` : null

  // A code is the stronger key, but one sheet of a workbook routinely drops
  // the code column while still naming the same article, so the name is a
  // fallback — rather than create a second product the tenant would have to
  // merge by hand. Only where that does not overrule a code: two products
  // with the same name and *different* codes are two products, and stay so.
  const sameName = byName.get(key(product.name))
  const sameNameCode = sameName?.product.code?.trim()
  const nameMatch = sameName && (!sameNameCode || !code || key(sameNameCode) === key(code)) ? sameName : undefined
  const existing = (codeId ? products.get(codeId) : undefined) ?? nameMatch

  if (!existing) {
    const draft: ProductDraft = {
      product: { ...product, barcodes: undefined, variants: [] },
      sheets: [sheet],
      barcodes: new Map(),
      variants: new Map(),
    }
    order.push(draft)
    products.set(codeId ?? `name:${key(product.name)}`, draft)
    if (!byName.has(key(product.name))) byName.set(key(product.name), draft)
    mergeBarcodes(draft, product)
    for (const variant of product.variants) mergeVariant(draft, variant, sheet, warn)
    return
  }

  // Matched by name onto a product that had no code: index it under the code
  // this sheet supplies, so a third sheet carrying the code finds it directly.
  if (codeId && !products.has(codeId)) products.set(codeId, existing)

  const kept = existing.product.code?.trim()
  const at = `${existing.product.name}${kept || code ? ` (${kept ?? code})` : ""}`
  if (!existing.sheets.includes(sheet)) existing.sheets.push(sheet)

  keepFirst(existing.product as Record<string, unknown>, product as Record<string, unknown>, "code", at, sheet, warn)
  keepFirst(existing.product as Record<string, unknown>, product as Record<string, unknown>, "description", at, sheet, warn)
  keepFirst(existing.product as Record<string, unknown>, product as Record<string, unknown>, "status", at, sheet, warn)
  keepFirst(existing.product as Record<string, unknown>, product as Record<string, unknown>, "category_slug", at, sheet, warn)

  if (product.tags?.length) {
    const tags = new Set([...(existing.product.tags ?? []), ...product.tags])
    existing.product.tags = [...tags]
  }
  existing.product.attributes = mergeAttributes(existing.product.attributes, product.attributes, at, sheet, warn)

  const rows = [...(existing.product.metadata?.source_rows ?? []), ...(product.metadata?.source_rows ?? [])]
  if (rows.length) existing.product.metadata = { ...existing.product.metadata, source_rows: [...new Set(rows)] }

  mergeBarcodes(existing, product)
  for (const variant of product.variants) mergeVariant(existing, variant, sheet, warn)
}

/**
 * Adds this sheet's codes to the article. A value already on it is left as it
 * was — two sheets listing the same barcode is the normal case for an article
 * that appears on both — and only the first code to claim primary keeps it,
 * since the plan may carry just one.
 */
function mergeBarcodes(draft: ProductDraft, product: PlanProduct) {
  for (const barcode of product.barcodes ?? []) {
    const value = barcode.value.trim()
    if (draft.barcodes.has(value)) continue
    const primary = barcode.is_primary && ![...draft.barcodes.values()].some((b) => b.is_primary)
    draft.barcodes.set(value, { ...barcode, value, is_primary: primary ? true : undefined })
  }
}

function mergeVariant(draft: ProductDraft, variant: PlanVariant, sheet: string, warn: (at: string, message: string) => void) {
  const id = key(variant.name)
  const existing = draft.variants.get(id)

  if (!existing) {
    const fresh: VariantDraft = { variant: { ...variant, sizes: [] }, sheet, sizes: new Map() }
    draft.variants.set(id, fresh)
    for (const size of variant.sizes ?? []) mergeSize(fresh, size, sheet, draft.product.name, warn)
    return
  }

  const at = `${draft.product.name} › ${existing.variant.name}`
  keepFirst(existing.variant as Record<string, unknown>, variant as Record<string, unknown>, "variant_type_key", at, sheet, warn)
  keepFirst(existing.variant as Record<string, unknown>, variant as Record<string, unknown>, "supplier_name", at, sheet, warn)
  keepFirst(existing.variant as Record<string, unknown>, variant as Record<string, unknown>, "status", at, sheet, warn)
  existing.variant.attributes = mergeAttributes(existing.variant.attributes, variant.attributes, at, sheet, warn)

  for (const size of variant.sizes ?? []) mergeSize(existing, size, sheet, draft.product.name, warn)
}

function mergeSize(
  draft: VariantDraft,
  size: PlanSize,
  sheet: string,
  productName: string,
  warn: (at: string, message: string) => void
) {
  const id = key(label(size.label))
  const existing = draft.sizes.get(id)
  const at = `${productName} › ${draft.variant.name} › ${label(size.label)}`

  const target: SizeDraft =
    existing ??
    (() => {
      const fresh: SizeDraft = { size: { ...size, opening_stock: undefined }, sheet, stock: new Map() }
      draft.sizes.set(id, fresh)
      return fresh
    })()

  if (existing) {
    keepFirst(existing.size as Record<string, unknown>, size as Record<string, unknown>, "sku", at, sheet, warn)
    keepFirst(existing.size as Record<string, unknown>, size as Record<string, unknown>, "unit", at, sheet, warn)
    if (isBlank(existing.size.sort) && !isBlank(size.sort)) existing.size.sort = size.sort
    existing.size.attributes = mergeAttributes(existing.size.attributes, size.attributes, at, sheet, warn)
  }

  for (const line of size.opening_stock ?? []) {
    const location = line.location_code.trim()
    const seen = target.stock.get(location)
    if (!seen) {
      target.stock.set(location, { line: { ...line, location_code: location }, sheet })
      continue
    }
    if (seen.line.quantity.trim() === line.quantity.trim()) continue
    // Two counts for one shelf. Adding them double-counts an overlap and
    // taking the larger invents a number, so the first sheet's figure stands
    // and the reviewer is handed both.
    warn(
      at,
      `“${seen.sheet}” counts ${seen.line.quantity} at ${location} and “${sheet}” counts ${line.quantity}; kept ${seen.line.quantity}`
    )
  }
}

/** Fills a field the first sheet left empty; reports a value two sheets disagree on. */
function keepFirst(
  into: Record<string, unknown>,
  from: Record<string, unknown>,
  field: string,
  at: string,
  sheet: string,
  warn: (at: string, message: string) => void
) {
  const next = from[field]
  if (isBlank(next)) return
  if (isBlank(into[field])) {
    into[field] = next
    return
  }
  if (!same(into[field], next)) {
    warn(at, `${field} is “${String(into[field])}” on one sheet and “${String(next)}” on “${sheet}”; kept the first`)
  }
}

function mergeAttributes(
  into: Record<string, unknown> | null | undefined,
  from: Record<string, unknown> | null | undefined,
  at: string,
  sheet: string,
  warn: (at: string, message: string) => void
): Record<string, unknown> | undefined {
  if (!from || !Object.keys(from).length) return into ?? undefined
  const merged: Record<string, unknown> = { ...into }
  for (const [field, value] of Object.entries(from)) {
    if (isBlank(merged[field])) {
      merged[field] = value
    } else if (!same(merged[field], value)) {
      warn(`${at}.attributes`, `${field} is “${String(merged[field])}” on one sheet and “${String(value)}” on “${sheet}”; kept the first`)
    }
  }
  return merged
}
