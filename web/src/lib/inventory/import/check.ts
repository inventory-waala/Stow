import type { Category, Location, VariantType } from "../types"
import type { ImportPlan } from "./plan"

/**
 * Reviewing a plan: what it conflicts with, and what it adds up to. Split out
 * of `plan.ts` so it carries no zod import — the Excel import merges several
 * sheets' plans in the browser and re-checks the merged whole there, and the
 * wire schema has no business in that bundle.
 */

/** What the catalogue already has, for resolving the plan's human keys. */
export interface PlanContext {
  variantTypes: VariantType[]
  categories: Category[]
  locations: Location[]
}

export interface PlanProblem {
  /** Where it is, as a path a reviewer can follow: `products[3].variants[0]`. */
  at: string
  message: string
  /** `error` blocks the import; `warning` is worth a look but will still apply. */
  level: "error" | "warning"
}

/**
 * Keys that must never reach the product tree: pricing lives in billing, so a
 * rate that arrives on a size (or hidden in its `attributes`) is a prompt
 * failure we surface rather than quietly import.
 */
const MONETARY_KEY = /^(cost_price|sell_price|price|rate|mrp|amount|margin|discount|currency|tax|tax_rate|gst|gst_percent|gst_rate|cgst|sgst|igst|landed_cost|purchase_price|selling_price)$/i

function scanForMoney(obj: Record<string, unknown> | null | undefined, at: string, out: PlanProblem[]) {
  if (!obj) return
  for (const key of Object.keys(obj)) {
    if (MONETARY_KEY.test(key)) {
      out.push({
        at,
        level: "error",
        message: `"${key}" is a price — pricing belongs to billing, not inventory. Move it to the plan's pricing list.`,
      })
    }
  }
}

/**
 * Checks a plan against the tenant's catalogue and against the uniqueness the
 * database enforces, so a reviewer sees every problem at once instead of
 * discovering them one failed POST at a time.
 */
export function validatePlan(plan: ImportPlan, ctx: PlanContext): PlanProblem[] {
  const problems: PlanProblem[] = []

  const typeByKey = new Map(ctx.variantTypes.map((t) => [t.key, t]))
  const locationCodes = new Set(ctx.locations.map((l) => l.code))
  const categorySlugs = new Set([
    ...ctx.categories.map((c) => c.slug),
    ...(plan.categories ?? []).map((c) => c.slug),
  ])

  const codes = new Map<string, string>()
  const skus = new Map<string, string>()
  const barcodes = new Map<string, string>()

  const seenOnce = (seen: Map<string, string>, value: string, at: string, what: string) => {
    const first = seen.get(value)
    if (first) {
      problems.push({ at, level: "error", message: `${what} "${value}" is also used by ${first}` })
      return
    }
    seen.set(value, at)
  }

  plan.products.forEach((product, pi) => {
    const pAt = `products[${pi}] "${product.name}"`
    if (product.code) seenOnce(codes, product.code, pAt, "Product code")
    if (product.category_slug && !categorySlugs.has(product.category_slug)) {
      problems.push({
        at: pAt,
        level: "error",
        message: `Category "${product.category_slug}" does not exist and is not declared in the plan`,
      })
    }
    scanForMoney(product.attributes, `${pAt}.attributes`, problems)

    // Barcodes name the article, so they are unique per product and only one
    // of them is the code a fresh label carries.
    const primaries = (product.barcodes ?? []).filter((b) => b.is_primary).length
    if (primaries > 1) {
      problems.push({ at: pAt, level: "error", message: `${primaries} barcodes are marked primary; only one may be` })
    }
    for (const barcode of product.barcodes ?? []) {
      seenOnce(barcodes, barcode.value, pAt, "Barcode")
    }

    const variantNames = new Set<string>()
    product.variants.forEach((variant) => {
      const vAt = `${pAt} › ${variant.name}`
      if (variantNames.has(variant.name)) {
        problems.push({ at: vAt, level: "error", message: `Variant "${variant.name}" is listed twice in this product` })
      }
      variantNames.add(variant.name)
      scanForMoney(variant.attributes, `${vAt}.attributes`, problems)

      const type = variant.variant_type_key ? typeByKey.get(variant.variant_type_key) : undefined
      if (variant.variant_type_key && !type) {
        problems.push({
          at: vAt,
          level: "error",
          message: `Variant type "${variant.variant_type_key}" does not exist in this workspace`,
        })
      }

      const sizes = variant.sizes ?? []
      if (!sizes.length) {
        problems.push({ at: vAt, level: "warning", message: `No sizes given; one "Default" size will be created` })
      }

      // A type with no axis is a single stock unit: exactly one "Default".
      if (type && !type.axis_key && sizes.length > 1) {
        problems.push({
          at: vAt,
          level: "error",
          message: `Variant type "${type.name}" is a single unit but ${sizes.length} sizes were given`,
        })
      }

      const labels = new Set<string>()
      sizes.forEach((size) => {
        const label = size.label?.trim() || "Default"
        const sAt = `${vAt} › ${label}`
        if (labels.has(label)) {
          problems.push({ at: sAt, level: "error", message: `Size "${label}" is listed twice in this variant` })
        }
        labels.add(label)
        scanForMoney(size.attributes, `${sAt}.attributes`, problems)
        scanForMoney(size as Record<string, unknown>, sAt, problems)

        if (type && !type.axis_free && type.axis_values.length && !type.axis_values.includes(label)) {
          problems.push({
            at: sAt,
            level: "error",
            message: `${type.axis_label ?? "Size"} "${label}" is not one of ${type.axis_values.join(", ")}`,
          })
        }
        if (size.sku) seenOnce(skus, size.sku, sAt, "SKU")

        for (const stock of size.opening_stock ?? []) {
          if (!locationCodes.has(stock.location_code)) {
            problems.push({
              at: sAt,
              level: "error",
              message: `Location "${stock.location_code}" does not exist in this workspace`,
            })
          }
        }
      })
    })
  })

  // Pricing is handed to billing untouched, but an entry that resolves to no
  // size is a silent data loss, so flag it here while the rows are on screen.
  const sizeKeys = new Set<string>()
  for (const p of plan.products) {
    for (const v of p.variants) {
      for (const s of v.sizes ?? [{}]) {
        sizeKeys.add(`${p.code ?? p.name}\u0000${v.name}\u0000${s.label?.trim() || "Default"}`)
      }
    }
  }
  ;(plan.pricing ?? []).forEach((entry, i) => {
    if (entry.sku && skus.has(entry.sku)) return
    const key = `${entry.product_code ?? ""}\u0000${entry.variant_name ?? ""}\u0000${entry.size_label ?? "Default"}`
    if (!sizeKeys.has(key)) {
      problems.push({
        at: `pricing[${i}]`,
        level: "warning",
        message: `Does not match any size in the plan (${
          entry.sku ?? ([entry.product_code, entry.variant_name, entry.size_label].filter(Boolean).join(" / ") || "no identifiers")
        })`,
      })
    }
  })

  return problems
}

export interface PlanSummary {
  products: number
  variants: number
  sizes: number
  barcodes: number
  stockLines: number
  /** Total opening quantity across every size and location. */
  units: number
  newCategories: number
  proposedTypes: number
  pricingEntries: number
  needsReview: number
}

export function summarizePlan(plan: ImportPlan): PlanSummary {
  let variants = 0
  let sizes = 0
  let barcodes = 0
  let stockLines = 0
  let units = 0

  for (const product of plan.products) {
    variants += product.variants.length
    barcodes += (product.barcodes ?? []).length
    for (const variant of product.variants) {
      const list = variant.sizes ?? []
      sizes += list.length || 1
      for (const size of list) {
        for (const stock of size.opening_stock ?? []) {
          stockLines += 1
          units += Number(stock.quantity) || 0
        }
      }
    }
  }

  return {
    products: plan.products.length,
    variants,
    sizes,
    barcodes,
    stockLines,
    units,
    newCategories: (plan.categories ?? []).length,
    proposedTypes: (plan.proposed_variant_types ?? []).length,
    pricingEntries: (plan.pricing ?? []).length,
    needsReview: (plan.needs_review ?? []).length,
  }
}
