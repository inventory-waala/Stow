/**
 * What `POST /imports/preview` and `POST /imports/apply` answer with. The web
 * app mirrors these in `web/src/lib/inventory/import/apply.ts`; change both
 * together.
 */

export type ImportAction = 'create' | 'update';

export interface ImportIssue {
  /** Where in the plan, as a reviewer can follow it: `NAVY › M`. */
  path: string;
  message: string;
}

export interface StockLinePreview {
  location_code: string;
  /** `in` adds to a new size; `set` replaces an existing size's count. */
  action: 'in' | 'set';
  quantity: string;
  reorder_at: string | null;
}

export interface SizePreview {
  label: string;
  sku: string | null;
  action: ImportAction;
  size_id: string | null;
  stock: StockLinePreview[];
}

export interface VariantPreview {
  name: string;
  action: ImportAction;
  variant_id: string | null;
  variant_type_key: string | null;
  sizes: SizePreview[];
}

export interface ProductPreview {
  /** Position in the request's `products`. */
  index: number;
  name: string;
  code: string | null;
  action: ImportAction;
  product_id: string | null;
  /** Any error keeps this product out of an apply; the others still go in. */
  errors: ImportIssue[];
  warnings: ImportIssue[];
  /** Codes to print on this article; a barcode names the product. */
  barcodes_added: string[];
  variants: VariantPreview[];
}

export interface CategoryPreview {
  slug: string;
  name: string;
  parent_slug: string | null;
  action: 'create' | 'exists';
}

export interface ImportCounts {
  create: number;
  update: number;
}

export interface ImportPreview {
  /** True when no product has an error. */
  ok: boolean;
  summary: {
    products: ImportCounts & { invalid: number };
    variants: ImportCounts;
    sizes: ImportCounts;
    barcodes_added: number;
    stock_lines: { in: number; set: number };
    categories_to_create: number;
  };
  categories: CategoryPreview[];
  /** Problems with the categories list itself; these block the whole apply. */
  errors: ImportIssue[];
  products: ProductPreview[];
}

export type ProductOutcome = 'created' | 'updated' | 'invalid' | 'failed';

export interface ProductResult {
  index: number;
  name: string;
  code: string | null;
  status: ProductOutcome;
  product_id: string | null;
  errors: ImportIssue[];
}

export interface ImportResult {
  import_id: string;
  summary: Record<ProductOutcome, number>;
  categories_created: string[];
  products: ProductResult[];
}
