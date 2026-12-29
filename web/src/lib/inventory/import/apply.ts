import type { ImportPlan, PlanProduct, PlanSize, PlanVariant } from "./plan"

/**
 * The strictly typed boundary between a reviewed import plan and
 * inventory-service. The plan is parsed loosely so its review can report
 * stray keys; what is sent to `POST /imports/preview` and `/imports/apply` is
 * rebuilt here field by field, so only keys the service accepts go out (it
 * rejects any other with a 400). Pricing, review rows and notes stay in the
 * browser: pricing belongs to billing.
 *
 * Mirrors `inventory-service/src/modules/imports/dto/import-plan.dto.ts` and
 * `import.types.ts` — change them together.
 */

export type ProductStatus = "ACTIVE" | "DRAFT" | "INACTIVE" | "ARCHIVED"

export interface ImportStockLine {
  location_code: string
  quantity: string
  reorder_at?: string
}

export interface ImportBarcode {
  value: string
  type?: string
  is_primary?: boolean
}

export interface ImportSize {
  label?: string
  sku?: string
  unit?: string
  sort?: number
  attributes?: Record<string, unknown>
  opening_stock?: ImportStockLine[]
}

export interface ImportVariant {
  name: string
  variant_type_key?: string
  supplier_name?: string
  status?: ProductStatus
  attributes?: Record<string, unknown>
  sizes?: ImportSize[]
}

export interface ImportProduct {
  name: string
  code?: string
  description?: string
  status?: ProductStatus
  category_slug?: string
  tags?: string[]
  attributes?: Record<string, unknown>
  /** The codes printed on this article; they belong to the product. */
  barcodes?: ImportBarcode[]
  source_rows?: number[]
  variants: ImportVariant[]
}

export interface ImportCategory {
  slug: string
  name: string
  parent_slug?: string
  attributes?: Record<string, unknown>
}

export interface ImportRequest {
  import_id: string
  file?: string
  categories: ImportCategory[]
  products: ImportProduct[]
}

// ── Responses ───────────────────────────────────────────────────────────

export type ImportAction = "create" | "update"

export interface ImportIssue {
  path: string
  message: string
}

export interface StockLinePreview {
  location_code: string
  /** `in` adds to a new size; `set` replaces an existing size's count. */
  action: "in" | "set"
  quantity: string
  reorder_at: string | null
}

export interface SizePreview {
  label: string
  sku: string | null
  action: ImportAction
  size_id: string | null
  stock: StockLinePreview[]
}

export interface VariantPreview {
  name: string
  action: ImportAction
  variant_id: string | null
  variant_type_key: string | null
  sizes: SizePreview[]
}

export interface ProductPreview {
  index: number
  name: string
  code: string | null
  action: ImportAction
  product_id: string | null
  errors: ImportIssue[]
  warnings: ImportIssue[]
  barcodes_added: string[]
  variants: VariantPreview[]
}

export interface ImportCounts {
  create: number
  update: number
}

export interface ImportPreview {
  ok: boolean
  summary: {
    products: ImportCounts & { invalid: number }
    variants: ImportCounts
    sizes: ImportCounts
    barcodes_added: number
    stock_lines: { in: number; set: number }
    categories_to_create: number
  }
  categories: Array<{ slug: string; name: string; parent_slug: string | null; action: "create" | "exists" }>
  errors: ImportIssue[]
  products: ProductPreview[]
}

export type ProductOutcome = "created" | "updated" | "invalid" | "failed"

export interface ProductResult {
  index: number
  name: string
  code: string | null
  status: ProductOutcome
  product_id: string | null
  errors: ImportIssue[]
}

export interface ImportResult {
  import_id: string
  summary: Record<ProductOutcome, number>
  categories_created: string[]
  products: ProductResult[]
}

// ── Plan → request ──────────────────────────────────────────────────────

const STATUSES = new Set<string>(["ACTIVE", "DRAFT", "INACTIVE", "ARCHIVED"])

/** Drops null, undefined and blank strings, so "absent" has one spelling. */
function str(value: string | null | undefined): string | undefined {
  const s = value?.trim()
  return s ? s : undefined
}

function status(value: string | null | undefined): ProductStatus | undefined {
  return value && STATUSES.has(value) ? (value as ProductStatus) : undefined
}

function obj(value: Record<string, unknown> | null | undefined): Record<string, unknown> | undefined {
  return value && Object.keys(value).length ? value : undefined
}

function size(s: PlanSize): ImportSize {
  return {
    label: str(s.label),
    sku: str(s.sku),
    unit: str(s.unit),
    sort: s.sort ?? undefined,
    attributes: obj(s.attributes),
    opening_stock: s.opening_stock?.length
      ? s.opening_stock.map((l) => ({
          location_code: l.location_code.trim(),
          quantity: l.quantity.trim(),
          reorder_at: str(l.reorder_at),
        }))
      : undefined,
  }
}

function variant(v: PlanVariant): ImportVariant {
  return {
    name: v.name.trim(),
    variant_type_key: str(v.variant_type_key),
    supplier_name: str(v.supplier_name),
    status: status(v.status),
    attributes: obj(v.attributes),
    sizes: v.sizes?.length ? v.sizes.map(size) : undefined,
  }
}

function product(p: PlanProduct): ImportProduct {
  const rows = p.metadata?.source_rows?.filter((n) => Number.isInteger(n))
  return {
    name: p.name.trim(),
    code: str(p.code),
    description: str(p.description),
    status: status(p.status),
    category_slug: str(p.category_slug),
    tags: p.tags?.length ? p.tags.map((t) => t.trim()).filter(Boolean) : undefined,
    attributes: obj(p.attributes),
    barcodes: p.barcodes?.length
      ? p.barcodes.map((b) => ({ value: b.value.trim(), type: b.type ?? undefined, is_primary: b.is_primary ?? undefined }))
      : undefined,
    source_rows: rows?.length ? rows : undefined,
    variants: p.variants.map(variant),
  }
}

/** The body for `/imports/preview` and `/imports/apply`. Same `importId` for both, and for a retry. */
export function toImportRequest(plan: ImportPlan, importId: string, fileName?: string): ImportRequest {
  return {
    import_id: importId,
    file: str(fileName),
    categories: (plan.categories ?? []).map((c) => ({
      slug: c.slug,
      name: c.name,
      parent_slug: str(c.parent_slug),
      attributes: obj(c.attributes),
    })),
    products: plan.products.map(product),
  }
}
