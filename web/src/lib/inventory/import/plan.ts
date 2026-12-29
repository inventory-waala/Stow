import { z } from "zod"

/**
 * The shape the model returns for one spreadsheet: an *import plan*, not an API
 * payload. It references categories, variant types and locations by the keys a
 * human can see (slug / key / code) because the model cannot know cuids, and
 * it carries opening stock per size because stock only exists once a size has
 * an id. The contract is documented in
 * `inventory-service/docs/excel-import-prompt.md` — keep the two in step.
 *
 * Objects are parsed loosely (unknown keys kept, not stripped) so that
 * `validatePlan` (in `check.ts`) can *report* a stray key — a price smuggled
 * onto a size, say — instead of silently dropping the evidence.
 *
 * A few fields carry provenance across a multi-sheet import (`source.sheets`,
 * `metadata.source_sheets`, `needs_review[].sheet`). The model is never asked
 * for those: `mergePlans` writes them when it folds one sheet's plan into the
 * next, and they stay in the browser — `toImportRequest` does not forward them.
 */

const DECIMAL = /^-?\d{1,14}(\.\d{1,4})?$/
const NON_NEGATIVE = /^\d{1,14}(\.\d{1,4})?$/

const decimal = z.string().trim().regex(DECIMAL, "not a decimal with up to 4 places")
const quantity = z.string().trim().regex(NON_NEGATIVE, "not a non-negative decimal")

const attributes = z.record(z.string(), z.unknown())

export const BARCODE_TYPES = [
  "CODE128", "CODE39", "CODE93", "EAN13", "EAN8", "UPC_A", "UPC_E",
  "QR_CODE", "DATA_MATRIX", "PDF417", "AZTEC", "CODABAR", "ITF", "CUSTOM",
] as const

const statusSchema = z.enum(["ACTIVE", "DRAFT", "INACTIVE", "ARCHIVED"])

const openingStockSchema = z.looseObject({
  location_code: z.string().trim().min(1),
  quantity,
  reorder_at: quantity.nullish(),
})

/**
 * A code printed on an article. It belongs to the product, not to one of its
 * sizes: the same label goes on the box whatever is inside it.
 */
const barcodeSchema = z.looseObject({
  value: z.string().trim().min(1).max(128),
  type: z.enum(BARCODE_TYPES).nullish(),
  is_primary: z.boolean().nullish(),
})

const sizeSchema = z.looseObject({
  label: z.string().trim().max(64).nullish(),
  sku: z.string().trim().max(128).nullish(),
  unit: z.string().trim().max(32).nullish(),
  sort: z.number().int().nullish(),
  attributes: attributes.nullish(),
  opening_stock: z.array(openingStockSchema).nullish(),
})

const variantSchema = z.looseObject({
  name: z.string().trim().min(1).max(200),
  variant_type_key: z.string().trim().nullish(),
  supplier_name: z.string().trim().max(200).nullish(),
  status: statusSchema.nullish(),
  attributes: attributes.nullish(),
  sizes: z.array(sizeSchema).max(200).nullish(),
})

const productSchema = z.looseObject({
  name: z.string().trim().min(1).max(200),
  code: z.string().trim().max(128).nullish(),
  description: z.string().max(4000).nullish(),
  status: statusSchema.nullish(),
  category_slug: z.string().trim().nullish(),
  tags: z.array(z.string().trim().max(64)).max(50).nullish(),
  attributes: attributes.nullish(),
  barcodes: z.array(barcodeSchema).max(20).nullish(),
  metadata: z
    .looseObject({
      source_rows: z.array(z.number()).nullish(),
      /** Which sheets this product was built from. Written by `mergePlans`. */
      source_sheets: z.array(z.string()).nullish(),
    })
    .nullish(),
  variants: z.array(variantSchema).min(1).max(200),
})

const pricingSchema = z.looseObject({
  sku: z.string().trim().nullish(),
  product_code: z.string().trim().nullish(),
  variant_name: z.string().trim().nullish(),
  size_label: z.string().trim().nullish(),
  currency: z.string().trim().max(8).nullish(),
  amounts: z.record(z.string(), z.union([decimal, z.string(), z.number()])).nullish(),
  metadata: z
    .looseObject({
      source_rows: z.array(z.number()).nullish(),
      source_sheets: z.array(z.string()).nullish(),
    })
    .nullish(),
})

export const importPlanSchema = z.looseObject({
  version: z.string().nullish(),
  source: z
    .looseObject({
      file: z.string().nullish(),
      sheet: z.string().nullish(),
      header_row: z.number().nullish(),
      rows_read: z.number().nullish(),
      rows_skipped: z.number().nullish(),
      /** Every sheet behind a merged plan, in the order they were read. */
      sheets: z.array(z.string()).nullish(),
    })
    .nullish(),
  categories: z
    .array(
      z.looseObject({
        slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]*$/, "slug must be lowercase letters, digits or -").max(64),
        name: z.string().trim().min(1).max(120),
        parent_slug: z.string().trim().nullish(),
        attributes: attributes.nullish(),
      })
    )
    .nullish(),
  proposed_variant_types: z
    .array(
      z.looseObject({
        key: z.string().trim().max(64),
        name: z.string().trim().max(120),
        description: z.string().nullish(),
        axis_key: z.string().trim().nullish(),
        attribute_schema: z.record(z.string(), z.unknown()).nullish(),
      })
    )
    .nullish(),
  products: z.array(productSchema),
  pricing: z.array(pricingSchema).nullish(),
  needs_review: z
    .array(
      z.looseObject({
        rows: z.array(z.number()).nullish(),
        /** Which sheet those rows are in. Written by `mergePlans`. */
        sheet: z.string().nullish(),
        raw: z.record(z.string(), z.unknown()).nullish(),
        issue: z.string(),
        question: z.string().nullish(),
      })
    )
    .nullish(),
  notes: z.array(z.string()).nullish(),
})

export type ImportPlan = z.infer<typeof importPlanSchema>
export type PlanProduct = z.infer<typeof productSchema>
export type PlanVariant = z.infer<typeof variantSchema>
export type PlanSize = z.infer<typeof sizeSchema>
