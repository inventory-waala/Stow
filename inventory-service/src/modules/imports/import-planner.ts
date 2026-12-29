import { ProductStatus } from '../../../generated/prisma/client';
import {
  SINGLE_UNIT_LABEL,
  type Axis,
} from '../products/product-schema.service';
import type {
  ImportCategoryDto,
  ImportPlanDto,
  ImportProductDto,
  ImportSizeDto,
  ImportVariantDto,
} from './dto/import-plan.dto';
import type {
  CategoryPreview,
  ImportAction,
  ImportIssue,
  ImportPreview,
  ProductPreview,
  SizePreview,
  VariantPreview,
} from './import.types';

/**
 * Works out what an import would do — which products, variants and sizes it
 * creates and which it updates — without touching the database. Everything it
 * needs about the tenant's catalogue arrives in a `CatalogSnapshot`, so the
 * matching rules can be tested on their own and the preview and the apply
 * are guaranteed to agree.
 *
 * Matching rules:
 * - A product matches an existing one by `code`. A product with no code is
 *   always new, unless this same import (by `import_id`) already created it.
 * - Inside a matched product, a variant matches by name, and inside a matched
 *   variant a size matches by its label.
 * - Nothing that the sheet leaves out is deleted or archived. Attributes are
 *   merged key by key, tags are added to, barcodes are added to the product.
 * - Stock on a new size is posted as an IN; stock on an existing size is set
 *   to the sheet's figure, so importing the same sheet twice changes nothing.
 */

// ── Snapshot ───────────────────────────────────────────────────────────────

export interface SnapshotType {
  id: string;
  key: string;
  name: string;
  axis_key: string | null;
  attribute_schema: unknown;
  updated_at: Date;
}

export interface ExistingSize {
  id: string;
  label: string;
  sku: string | null;
  unit: string;
  attributes: Record<string, unknown>;
}

export interface ExistingVariant {
  id: string;
  name: string;
  variant_type_id: string | null;
  attributes: Record<string, unknown>;
  metadata: Record<string, unknown>;
  sizes: ExistingSize[];
}

export interface ExistingProduct {
  id: string;
  code: string | null;
  name: string;
  tags: string[];
  attributes: Record<string, unknown>;
  metadata: Record<string, unknown>;
  /** Codes already printed on this article. */
  barcodes: Array<{ value: string; is_primary: boolean }>;
  variants: ExistingVariant[];
}

export interface CatalogSnapshot {
  typesByKey: Map<string, SnapshotType>;
  typesById: Map<string, SnapshotType>;
  /** Slugs of categories that already exist. */
  categorySlugs: Set<string>;
  /** Location code to id. */
  locations: Map<string, string>;
  productsByCode: Map<string, ExistingProduct>;
  /** Products without a code that this `import_id` created before, by plan index. */
  productsByImportIndex: Map<number, ExistingProduct>;
  /** Names of live products that have no code, to warn about likely duplicates. */
  uncodedNames: Set<string>;
  /** Every live SKU in the tenant, mapped to the size that holds it. */
  skuOwner: Map<string, string>;
  /** Every live barcode, mapped to the product it is printed on. */
  barcodeOwner: Map<string, string>;
}

/** The two schema questions the planner asks; ProductSchemaService answers them. */
export interface SchemaChecks {
  axisOf(type: SnapshotType): Axis | null;
  /** Problems with a variant's attributes against its type; empty when valid. */
  attributeProblems(
    type: SnapshotType,
    attributes: Record<string, unknown>,
  ): string[];
}

// ── Write plan (what apply executes) ───────────────────────────────────────

export interface StockWrite {
  location_id: string;
  location_code: string;
  action: 'in' | 'set';
  quantity: string;
  reorder_at: string | null;
}

export interface BarcodeWrite {
  value: string;
  type?: string | null;
  is_primary: boolean;
  metadata?: Record<string, unknown>;
}

export interface SizeWrite {
  action: ImportAction;
  size_id: string | null;
  label: string;
  sort: number;
  /** Only the fields to write; an update leaves out what the sheet left out. */
  sku: string | null | undefined;
  unit: string | null | undefined;
  attributes: Record<string, unknown> | undefined;
  stock: StockWrite[];
}

export interface VariantWrite {
  action: ImportAction;
  variant_id: string | null;
  name: string;
  variant_type_id: string | null;
  status: ProductStatus | null | undefined;
  attributes: Record<string, unknown> | undefined;
  metadata: Record<string, unknown>;
  sizes: SizeWrite[];
}

export interface ProductWrite {
  index: number;
  action: ImportAction;
  product_id: string | null;
  name: string;
  code: string | null;
  description: string | null | undefined;
  status: ProductStatus | null | undefined;
  category_slug: string | null | undefined;
  tags: string[] | undefined;
  attributes: Record<string, unknown> | undefined;
  metadata: Record<string, unknown>;
  /** Codes to print on this article; they belong to it, not to its sizes. */
  barcodes: BarcodeWrite[];
  variants: VariantWrite[];
}

export interface ImportPlanResult {
  preview: ImportPreview;
  /** Write plans for the products that passed, by plan index. */
  writes: Map<number, ProductWrite>;
  /** Categories to create, parents before children. */
  categoriesToCreate: ImportCategoryDto[];
}

/** Upper bound on sizes in one product, matching the product create endpoint. */
export const MAX_SIZES_PER_IMPORTED_PRODUCT = 1000;

/**
 * Pricing belongs to billing. A price that reaches the product tree — on a
 * size or hidden in some `attributes` — is rejected rather than imported.
 * Kept in step with MONETARY_KEY in web/src/lib/inventory/import/plan.ts.
 */
export const MONETARY_KEY =
  /^(cost_price|sell_price|price|rate|mrp|amount|margin|discount|currency|tax|tax_rate|gst|gst_percent|gst_rate|cgst|sgst|igst|landed_cost|purchase_price|selling_price)$/i;

// ── Planner ────────────────────────────────────────────────────────────────

export function planImport(
  dto: ImportPlanDto,
  snap: CatalogSnapshot,
  checks: SchemaChecks,
  importId: string,
): ImportPlanResult {
  const { categories, categoriesToCreate, errors } = planCategories(
    dto.categories ?? [],
    snap,
  );
  const knownSlugs = new Set([
    ...snap.categorySlugs,
    ...categories.map((c) => c.slug),
  ]);

  // Uniqueness across the whole file, so two products can't both claim one SKU.
  const seenCodes = new Map<string, string>();
  const seenSkus = new Map<string, string>();
  const seenBarcodes = new Map<string, string>();

  const products: ProductPreview[] = [];
  const writes = new Map<number, ProductWrite>();

  dto.products.forEach((p, index) => {
    const ctx = new ProductContext(index, p);
    const write = planProduct(
      ctx,
      p,
      snap,
      checks,
      knownSlugs,
      importId,
      dto.file ?? null,
      {
        codes: seenCodes,
        skus: seenSkus,
        barcodes: seenBarcodes,
      },
    );
    products.push(ctx.preview(write));
    if (!ctx.errors.length) writes.set(index, write);
  });

  const preview: ImportPreview = {
    ok: errors.length === 0 && products.every((p) => p.errors.length === 0),
    summary: summarize(products, categories),
    categories,
    errors,
    products,
  };
  return { preview, writes, categoriesToCreate };
}

class ProductContext {
  readonly errors: ImportIssue[] = [];
  readonly warnings: ImportIssue[] = [];
  constructor(
    readonly index: number,
    readonly dto: ImportProductDto,
  ) {}

  error(path: string, message: string) {
    this.errors.push({ path, message });
  }
  warn(path: string, message: string) {
    this.warnings.push({ path, message });
  }

  preview(write: ProductWrite): ProductPreview {
    return {
      index: this.index,
      name: this.dto.name,
      code: this.dto.code ?? null,
      action: write.action,
      product_id: write.product_id,
      errors: this.errors,
      warnings: this.warnings,
      barcodes_added: write.barcodes.map((b) => b.value),
      variants: write.variants.map((v): VariantPreview => ({
        name: v.name,
        action: v.action,
        variant_id: v.variant_id,
        variant_type_key:
          this.dto.variants.find((d) => d.name === v.name)?.variant_type_key ??
          null,
        sizes: v.sizes.map((s): SizePreview => ({
          label: s.label,
          sku: s.sku ?? null,
          action: s.action,
          size_id: s.size_id,
          stock: s.stock.map((l) => ({
            location_code: l.location_code,
            action: l.action,
            quantity: l.quantity,
            reorder_at: l.reorder_at,
          })),
        })),
      })),
    };
  }
}

interface Seen {
  codes: Map<string, string>;
  skus: Map<string, string>;
  barcodes: Map<string, string>;
}

function planProduct(
  ctx: ProductContext,
  p: ImportProductDto,
  snap: CatalogSnapshot,
  checks: SchemaChecks,
  knownSlugs: Set<string>,
  importId: string,
  file: string | null,
  seen: Seen,
): ProductWrite {
  const where = p.code ? `${p.name} (${p.code})` : p.name;

  if (p.code) firstUse(ctx, seen.codes, p.code, where, 'Product code');
  if (p.category_slug && !knownSlugs.has(p.category_slug)) {
    ctx.error(
      where,
      `Category "${p.category_slug}" does not exist and is not in the import's categories`,
    );
  }
  scanForMoney(ctx, where, p.attributes);

  const existing =
    (p.code ? snap.productsByCode.get(p.code) : undefined) ??
    (p.code ? undefined : snap.productsByImportIndex.get(ctx.index));
  if (!existing && !p.code && snap.uncodedNames.has(p.name)) {
    ctx.warn(
      where,
      'A product with this name already exists. Without a code it is added as a separate product',
    );
  }

  const barcodes = planBarcodes(ctx, where, p, existing ?? null, snap, seen);

  const importMeta = {
    id: importId,
    index: ctx.index,
    ...(file ? { file } : {}),
    ...(p.source_rows?.length ? { source_rows: p.source_rows } : {}),
  };

  const variantNames = new Set<string>();
  const variants: VariantWrite[] = [];
  let sizeCount = 0;
  for (const v of p.variants) {
    const vWhere = `${where} › ${v.name}`;
    if (variantNames.has(v.name)) {
      ctx.error(vWhere, `Variant "${v.name}" is listed twice in this product`);
      continue;
    }
    variantNames.add(v.name);
    const match = existing?.variants.find((e) => e.name === v.name);
    const write = planVariant(
      ctx,
      vWhere,
      v,
      match ?? null,
      snap,
      checks,
      seen,
      importId,
    );
    if (write) {
      variants.push(write);
      sizeCount += write.sizes.length;
    }
  }
  if (sizeCount > MAX_SIZES_PER_IMPORTED_PRODUCT) {
    ctx.error(
      where,
      `${sizeCount} sizes is more than the ${MAX_SIZES_PER_IMPORTED_PRODUCT} one product can take at once`,
    );
  }

  if (!existing) {
    return {
      index: ctx.index,
      action: 'create',
      product_id: null,
      name: p.name,
      code: p.code ?? null,
      description: p.description ?? undefined,
      status: p.status ?? undefined,
      category_slug: p.category_slug ?? undefined,
      tags: p.tags ?? [],
      attributes: p.attributes ?? {},
      metadata: { import: importMeta },
      barcodes,
      variants,
    };
  }

  return {
    index: ctx.index,
    action: 'update',
    product_id: existing.id,
    name: p.name,
    code: existing.code,
    description: p.description ?? undefined,
    status: p.status ?? undefined,
    category_slug: p.category_slug ?? undefined,
    tags: p.tags?.length ? union(existing.tags, p.tags) : undefined,
    attributes: p.attributes
      ? { ...existing.attributes, ...p.attributes }
      : undefined,
    metadata: { ...existing.metadata, import: importMeta },
    barcodes,
    variants,
  };
}

function planVariant(
  ctx: ProductContext,
  where: string,
  v: ImportVariantDto,
  existing: ExistingVariant | null,
  snap: CatalogSnapshot,
  checks: SchemaChecks,
  seen: Seen,
  importId: string,
): VariantWrite | null {
  scanForMoney(ctx, where, v.attributes);

  let type: SnapshotType | null = null;
  if (v.variant_type_key) {
    type = snap.typesByKey.get(v.variant_type_key) ?? null;
    if (!type) {
      ctx.error(
        where,
        `Variant type "${v.variant_type_key}" does not exist in this workspace`,
      );
      return null;
    }
  }
  if (existing) {
    const current = existing.variant_type_id
      ? (snap.typesById.get(existing.variant_type_id) ?? null)
      : null;
    if (type && current?.id !== type.id) {
      ctx.error(
        where,
        `This variant is already ${current ? `a "${current.name}"` : 'untyped'}. Change its type on the product page, not by import`,
      );
      return null;
    }
    type = current;
  }

  const attributes = existing
    ? v.attributes
      ? { ...existing.attributes, ...v.attributes }
      : undefined
    : (v.attributes ?? {});
  if (type && (attributes !== undefined || !existing)) {
    for (const problem of checks.attributeProblems(type, attributes ?? {})) {
      ctx.error(where, `Attributes: ${problem}`);
    }
  }

  const sizes = planSizes(
    ctx,
    where,
    v.sizes ?? [],
    type,
    existing,
    checks,
    snap,
    seen,
  );

  const metadata: Record<string, unknown> = { ...(existing?.metadata ?? {}) };
  if (v.supplier_name) {
    // vendor-service owns suppliers; until it can resolve a name to an id the
    // name is kept here rather than in attributes, which the type validates.
    metadata.supplier_name = v.supplier_name;
  }
  if (!existing) metadata.import = { id: importId };

  return {
    action: existing ? 'update' : 'create',
    variant_id: existing?.id ?? null,
    name: v.name,
    variant_type_id: type?.id ?? null,
    status: v.status ?? undefined,
    attributes,
    metadata,
    sizes,
  };
}

function planSizes(
  ctx: ProductContext,
  where: string,
  given: ImportSizeDto[],
  type: SnapshotType | null,
  existing: ExistingVariant | null,
  checks: SchemaChecks,
  snap: CatalogSnapshot,
  seen: Seen,
): SizeWrite[] {
  const axis = type ? checks.axisOf(type) : null;
  const labelled = labelSizes(ctx, where, given, type, axis);
  const out: SizeWrite[] = [];
  const labels = new Set<string>();
  const nextSort = existing?.sizes.length ?? 0;

  labelled.forEach(({ label, size }, i) => {
    const sWhere = `${where} › ${label}`;
    if (labels.has(label)) {
      ctx.error(sWhere, `Size "${label}" is listed twice in this variant`);
      return;
    }
    labels.add(label);
    scanForMoney(ctx, sWhere, size.attributes);

    const match = existing?.sizes.find((s) => s.label === label) ?? null;

    let sku: string | null | undefined = size.sku ?? undefined;
    if (size.sku) {
      firstUse(ctx, seen.skus, size.sku, sWhere, 'SKU');
      const owner = snap.skuOwner.get(size.sku);
      if (owner && owner !== match?.id) {
        ctx.error(sWhere, `SKU "${size.sku}" already belongs to another size`);
      } else if (match && match.sku === size.sku) {
        sku = undefined; // unchanged
      } else if (match?.sku) {
        ctx.warn(sWhere, `SKU changes from "${match.sku}" to "${size.sku}"`);
      }
    }

    const stock = planStock(ctx, sWhere, size, match ? 'set' : 'in', snap);

    if (match) {
      out.push({
        action: 'update',
        size_id: match.id,
        label,
        sort: size.sort ?? 0,
        sku,
        unit: size.unit && size.unit !== match.unit ? size.unit : undefined,
        attributes: size.attributes
          ? { ...match.attributes, ...size.attributes }
          : undefined,
        stock,
      });
    } else {
      out.push({
        action: 'create',
        size_id: null,
        label,
        sort: size.sort ?? nextSort + i,
        sku: size.sku ?? null,
        unit: size.unit ?? null,
        attributes: size.attributes ?? {},
        stock,
      });
    }
  });
  return out;
}

/**
 * Gives every size its label by the variant type's rules: a single-unit type
 * has exactly one "Default"; a type with a choice axis only takes its listed
 * values; an untyped variant takes any label, "Default" when blank.
 */
function labelSizes(
  ctx: ProductContext,
  where: string,
  given: ImportSizeDto[],
  type: SnapshotType | null,
  axis: Axis | null,
): Array<{ label: string; size: ImportSizeDto }> {
  if (type && !axis) {
    if (given.length > 1) {
      ctx.error(
        where,
        `Variant type "${type.name}" is a single unit, but ${given.length} sizes were given`,
      );
    }
    const label = given[0]?.label?.trim();
    if (label && label !== SINGLE_UNIT_LABEL) {
      ctx.error(
        where,
        `Variant type "${type.name}" is a single unit; its one size is "${SINGLE_UNIT_LABEL}", not "${label}"`,
      );
    }
    return [{ label: SINGLE_UNIT_LABEL, size: given[0] ?? {} }];
  }
  if (!given.length) {
    if (axis) {
      ctx.error(where, `Give at least one ${axis.label} for this variant`);
      return [];
    }
    return [{ label: SINGLE_UNIT_LABEL, size: {} }];
  }
  return given.map((size) => {
    const label = size.label?.trim() || (axis ? '' : SINGLE_UNIT_LABEL);
    if (!label) {
      ctx.error(where, `Every size needs a ${axis!.label}`);
    } else if (axis && !axis.free && !axis.values.includes(label)) {
      ctx.error(
        `${where} › ${label}`,
        `${axis.label} "${label}" is not allowed by variant type "${type!.name}" (allowed: ${axis.values.join(', ')})`,
      );
    }
    return { label, size };
  });
}

/**
 * The codes printed on one article. A barcode names the product, so it is
 * planned once per product rather than once per size, and a value already
 * printed on a different article is an error — the scan would be ambiguous.
 */
function planBarcodes(
  ctx: ProductContext,
  where: string,
  p: ImportProductDto,
  match: ExistingProduct | null,
  snap: CatalogSnapshot,
  seen: Seen,
): BarcodeWrite[] {
  const given = p.barcodes ?? [];
  if (given.filter((b) => b.is_primary).length > 1) {
    ctx.error(where, 'More than one barcode is marked primary');
  }
  const hasPrimary = !!match?.barcodes.some((b) => b.is_primary);
  const out: BarcodeWrite[] = [];
  for (const b of given) {
    firstUse(ctx, seen.barcodes, b.value, where, 'Barcode');
    const owner = snap.barcodeOwner.get(b.value);
    if (owner && owner !== match?.id) {
      ctx.error(
        where,
        `Barcode "${b.value}" already belongs to another product`,
      );
      continue;
    }
    if (owner) continue; // already on this product
    out.push({
      value: b.value,
      type: b.type,
      is_primary: false,
      metadata: b.metadata,
    });
  }
  // One primary per product: the one the sheet marks, else the first new one,
  // and never a second primary next to the one the article already carries.
  if (out.length && !hasPrimary) {
    const marked = given.find(
      (b) => b.is_primary && out.some((o) => o.value === b.value),
    );
    (out.find((o) => o.value === marked?.value) ?? out[0]).is_primary = true;
  } else if (
    hasPrimary &&
    given.some((b) => b.is_primary && out.some((o) => o.value === b.value))
  ) {
    ctx.warn(
      where,
      'This product already has a primary barcode; the new one is added as a secondary barcode',
    );
  }
  return out;
}

function planStock(
  ctx: ProductContext,
  where: string,
  size: ImportSizeDto,
  action: 'in' | 'set',
  snap: CatalogSnapshot,
): StockWrite[] {
  const out: StockWrite[] = [];
  const locations = new Set<string>();
  for (const line of size.opening_stock ?? []) {
    const id = snap.locations.get(line.location_code);
    if (!id) {
      ctx.error(
        where,
        `Location "${line.location_code}" does not exist in this workspace`,
      );
      continue;
    }
    if (locations.has(line.location_code)) {
      ctx.error(
        where,
        `Location "${line.location_code}" is listed twice for this size`,
      );
      continue;
    }
    locations.add(line.location_code);
    out.push({
      location_id: id,
      location_code: line.location_code,
      action,
      quantity: line.quantity,
      reorder_at: line.reorder_at ?? null,
    });
  }
  return out;
}

/**
 * Categories in the import that don't exist yet, ordered parents first. A
 * parent may be an existing category or another one in the same import.
 */
function planCategories(
  given: ImportCategoryDto[],
  snap: CatalogSnapshot,
): {
  categories: CategoryPreview[];
  categoriesToCreate: ImportCategoryDto[];
  errors: ImportIssue[];
} {
  const errors: ImportIssue[] = [];
  const categories: CategoryPreview[] = [];
  const pending = new Map<string, ImportCategoryDto>();

  for (const c of given) {
    if (pending.has(c.slug) || categories.some((x) => x.slug === c.slug)) {
      errors.push({
        path: `categories › ${c.slug}`,
        message: `Category "${c.slug}" is listed twice`,
      });
      continue;
    }
    if (snap.categorySlugs.has(c.slug)) {
      categories.push({
        slug: c.slug,
        name: c.name,
        parent_slug: c.parent_slug ?? null,
        action: 'exists',
      });
    } else {
      pending.set(c.slug, c);
    }
  }

  const ordered: ImportCategoryDto[] = [];
  const placed = new Set(snap.categorySlugs);
  let progress = true;
  while (pending.size && progress) {
    progress = false;
    for (const [slug, c] of pending) {
      if (!c.parent_slug || placed.has(c.parent_slug)) {
        ordered.push(c);
        placed.add(slug);
        pending.delete(slug);
        progress = true;
      }
    }
  }
  for (const c of pending.values()) {
    errors.push({
      path: `categories › ${c.slug}`,
      message: `Parent category "${c.parent_slug}" does not exist, is not in the import, or forms a loop`,
    });
  }
  for (const c of ordered) {
    categories.push({
      slug: c.slug,
      name: c.name,
      parent_slug: c.parent_slug ?? null,
      action: 'create',
    });
  }
  return {
    categories,
    categoriesToCreate: errors.length ? [] : ordered,
    errors,
  };
}

function summarize(
  products: ProductPreview[],
  categories: CategoryPreview[],
): ImportPreview['summary'] {
  const summary: ImportPreview['summary'] = {
    products: { create: 0, update: 0, invalid: 0 },
    variants: { create: 0, update: 0 },
    sizes: { create: 0, update: 0 },
    barcodes_added: 0,
    stock_lines: { in: 0, set: 0 },
    categories_to_create: categories.filter((c) => c.action === 'create')
      .length,
  };
  for (const p of products) {
    if (p.errors.length) {
      summary.products.invalid += 1;
      continue;
    }
    summary.products[p.action] += 1;
    summary.barcodes_added += p.barcodes_added.length;
    for (const v of p.variants) {
      summary.variants[v.action] += 1;
      for (const s of v.sizes) {
        summary.sizes[s.action] += 1;
        for (const l of s.stock) summary.stock_lines[l.action] += 1;
      }
    }
  }
  return summary;
}

function firstUse(
  ctx: ProductContext,
  seen: Map<string, string>,
  value: string,
  where: string,
  what: string,
) {
  const first = seen.get(value);
  if (first !== undefined) {
    ctx.error(where, `${what} "${value}" is also used by ${first}`);
    return;
  }
  seen.set(value, where);
}

function scanForMoney(
  ctx: ProductContext,
  where: string,
  obj: Record<string, unknown> | null | undefined,
) {
  if (!obj) return;
  for (const key of Object.keys(obj)) {
    if (MONETARY_KEY.test(key)) {
      ctx.error(
        where,
        `"${key}" is a price. Pricing belongs to billing, so it is not imported into inventory`,
      );
    }
  }
}

function union(a: string[], b: string[]) {
  return [...new Set([...a, ...b])];
}
