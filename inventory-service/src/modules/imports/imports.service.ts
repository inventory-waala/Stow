import { randomUUID } from 'crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JsonSchemaValidator } from '../../common/json-schema.validator';
import { ProductSchemaService } from '../products/product-schema.service';
import { StockService } from '../stock/stock.service';
import { AuthUser } from '../../auth/auth-user';
import { BarcodeType, Prisma } from '../../../generated/prisma/client';
import { ImportPlanDto } from './dto/import-plan.dto';
import {
  CatalogSnapshot,
  ExistingProduct,
  ImportPlanResult,
  planImport,
  ProductWrite,
  SchemaChecks,
  SnapshotType,
} from './import-planner';
import {
  ImportPreview,
  ImportResult,
  ProductOutcome,
  ProductResult,
} from './import.types';

type Tx = Prisma.TransactionClient;

/** Stock movements posted by an import carry this reference type. */
export const IMPORT_REFERENCE = 'excel-import';

const existingInclude = {
  // Barcodes are printed on the article, so they come with the product.
  barcodes: { select: { value: true, is_primary: true } },
  variants: {
    where: { deleted_at: null },
    include: { sizes: { where: { deleted_at: null } } },
  },
} satisfies Prisma.ProductInclude;

type ProductRow = Prisma.ProductGetPayload<{ include: typeof existingInclude }>;

/**
 * Bulk insert and update from an Excel import plan. `preview` reports what
 * would happen and every problem, without writing; `apply` writes each valid
 * product in its own transaction, so one bad row never strands the rest.
 */
@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly schema: ProductSchemaService,
    private readonly validator: JsonSchemaValidator,
    private readonly stock: StockService,
  ) {}

  async preview(tenantId: string, dto: ImportPlanDto): Promise<ImportPreview> {
    const importId = dto.import_id ?? randomUUID();
    return (await this.plan(tenantId, dto, importId)).preview;
  }

  async apply(
    tenantId: string,
    actor: AuthUser,
    dto: ImportPlanDto,
  ): Promise<ImportResult> {
    const importId = dto.import_id ?? randomUUID();
    const planned = await this.plan(tenantId, dto, importId);
    if (planned.preview.errors.length) {
      throw new BadRequestException({
        message: 'The import’s categories have problems; nothing was written',
        errors: planned.preview.errors.map((e) => `${e.path}: ${e.message}`),
      });
    }

    const categoriesCreated = await this.createCategories(tenantId, planned);
    const categoryIds = await this.categoryIds(tenantId, dto);

    const results: ProductResult[] = [];
    for (const preview of planned.preview.products) {
      const base = {
        index: preview.index,
        name: preview.name,
        code: preview.code,
      };
      const write = planned.writes.get(preview.index);
      if (!write) {
        results.push({
          ...base,
          status: 'invalid',
          product_id: null,
          errors: preview.errors,
        });
        continue;
      }
      try {
        const id = await this.prisma.$transaction(
          (tx) =>
            this.writeProduct(
              tx,
              tenantId,
              actor,
              importId,
              dto.file ?? null,
              write,
              categoryIds,
            ),
          { timeout: 30_000 },
        );
        results.push({
          ...base,
          status: write.action === 'create' ? 'created' : 'updated',
          product_id: id,
          errors: [],
        });
      } catch (e) {
        results.push({
          ...base,
          status: 'failed',
          product_id: write.product_id,
          errors: [
            {
              path: preview.code
                ? `${preview.name} (${preview.code})`
                : preview.name,
              message: describe(e),
            },
          ],
        });
        this.logger.warn(
          `Import ${importId} product ${preview.index} failed: ${describe(e)}`,
        );
      }
    }

    const summary: Record<ProductOutcome, number> = {
      created: 0,
      updated: 0,
      invalid: 0,
      failed: 0,
    };
    for (const r of results) summary[r.status] += 1;
    return {
      import_id: importId,
      summary,
      categories_created: categoriesCreated,
      products: results,
    };
  }

  // ── Planning ─────────────────────────────────────────────────────────────

  private async plan(
    tenantId: string,
    dto: ImportPlanDto,
    importId: string,
  ): Promise<ImportPlanResult> {
    const snapshot = await this.snapshot(tenantId, dto, importId);
    const checks: SchemaChecks = {
      axisOf: (type) => this.schema.axisOf(type as never),
      attributeProblems: (type, attributes) =>
        this.validator.problems(
          `${type.id}:vattr:${type.updated_at.toISOString()}:${type.axis_key ?? ''}`,
          this.schema.attributeSchema(type as never),
          attributes,
        ),
    };
    return planImport(dto, snapshot, checks, importId);
  }

  /** Reads just the part of the catalogue the import touches. */
  private async snapshot(
    tenantId: string,
    dto: ImportPlanDto,
    importId: string,
  ): Promise<CatalogSnapshot> {
    const codes = [
      ...new Set(
        dto.products.map((p) => p.code).filter((c): c is string => !!c),
      ),
    ];
    const uncoded = [
      ...new Set(dto.products.filter((p) => !p.code).map((p) => p.name)),
    ];
    const sizes = dto.products.flatMap((p) =>
      p.variants.flatMap((v) => v.sizes ?? []),
    );
    const skus = [
      ...new Set(sizes.map((s) => s.sku).filter((s): s is string => !!s)),
    ];
    const barcodes = [
      ...new Set(
        dto.products.flatMap((p) => (p.barcodes ?? []).map((b) => b.value)),
      ),
    ];

    const [
      types,
      categories,
      locations,
      byCode,
      byImport,
      sameNames,
      skuRows,
      barcodeRows,
    ] = await Promise.all([
      this.prisma.variantType.findMany({ where: { tenant_id: tenantId } }),
      this.prisma.category.findMany({
        where: { tenant_id: tenantId },
        select: { slug: true },
      }),
      this.prisma.location.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, code: true },
      }),
      codes.length
        ? this.prisma.product.findMany({
            where: {
              tenant_id: tenantId,
              deleted_at: null,
              code: { in: codes },
            },
            include: existingInclude,
          })
        : Promise.resolve([] as ProductRow[]),
      uncoded.length
        ? this.prisma.product.findMany({
            where: {
              tenant_id: tenantId,
              deleted_at: null,
              code: null,
              metadata: { path: ['import', 'id'], equals: importId },
            },
            include: existingInclude,
          })
        : Promise.resolve([] as ProductRow[]),
      uncoded.length
        ? this.prisma.product.findMany({
            where: {
              tenant_id: tenantId,
              deleted_at: null,
              code: null,
              name: { in: uncoded },
            },
            select: { name: true },
          })
        : Promise.resolve([] as Array<{ name: string }>),
      skus.length
        ? this.prisma.size.findMany({
            where: { tenant_id: tenantId, deleted_at: null, sku: { in: skus } },
            select: { id: true, sku: true },
          })
        : Promise.resolve([] as Array<{ id: string; sku: string | null }>),
      barcodes.length
        ? this.prisma.barcode.findMany({
            where: {
              tenant_id: tenantId,
              value: { in: barcodes },
              product: { deleted_at: null },
            },
            select: { product_id: true, value: true },
          })
        : Promise.resolve([] as Array<{ product_id: string; value: string }>),
    ]);

    const snapTypes: SnapshotType[] = types.map((t) => ({
      id: t.id,
      key: t.key,
      name: t.name,
      axis_key: t.axis_key,
      attribute_schema: t.attribute_schema,
      updated_at: t.updated_at,
    }));

    const productsByImportIndex = new Map<number, ExistingProduct>();
    for (const row of byImport) {
      const index = ((row.metadata as Record<string, any>)?.import ?? {}).index;
      if (typeof index === 'number')
        productsByImportIndex.set(index, toExisting(row));
    }

    return {
      typesByKey: new Map(snapTypes.map((t) => [t.key, t])),
      typesById: new Map(snapTypes.map((t) => [t.id, t])),
      categorySlugs: new Set(categories.map((c) => c.slug)),
      locations: new Map(locations.map((l) => [l.code, l.id])),
      productsByCode: new Map(byCode.map((p) => [p.code!, toExisting(p)])),
      productsByImportIndex,
      uncodedNames: new Set(sameNames.map((p) => p.name)),
      skuOwner: new Map(skuRows.map((s) => [s.sku!, s.id])),
      barcodeOwner: new Map(barcodeRows.map((b) => [b.value, b.product_id])),
    };
  }

  // ── Writing ──────────────────────────────────────────────────────────────

  private async createCategories(
    tenantId: string,
    planned: ImportPlanResult,
  ): Promise<string[]> {
    const created: string[] = [];
    for (const c of planned.categoriesToCreate) {
      const parent = c.parent_slug
        ? await this.prisma.category.findFirst({
            where: { tenant_id: tenantId, slug: c.parent_slug },
            select: { id: true },
          })
        : null;
      // skipDuplicates: a category created since the preview is simply reused.
      const { count } = await this.prisma.category.createMany({
        data: [
          {
            tenant_id: tenantId,
            slug: c.slug,
            name: c.name,
            parent_id: parent?.id ?? null,
            attributes: (c.attributes ?? {}) as Prisma.InputJsonValue,
          },
        ],
        skipDuplicates: true,
      });
      if (count) created.push(c.slug);
    }
    return created;
  }

  private async categoryIds(tenantId: string, dto: ImportPlanDto) {
    const slugs = [
      ...new Set(
        dto.products
          .map((p) => p.category_slug)
          .filter((s): s is string => !!s),
      ),
    ];
    if (!slugs.length) return new Map<string, string>();
    const rows = await this.prisma.category.findMany({
      where: { tenant_id: tenantId, slug: { in: slugs } },
      select: { id: true, slug: true },
    });
    return new Map(rows.map((r) => [r.slug, r.id]));
  }

  /** Writes one product, its variants, sizes, barcodes and stock. Returns its id. */
  private async writeProduct(
    tx: Tx,
    tenantId: string,
    actor: AuthUser,
    importId: string,
    file: string | null,
    w: ProductWrite,
    categoryIds: Map<string, string>,
  ): Promise<string> {
    const category_id = w.category_slug
      ? categoryIds.get(w.category_slug)
      : undefined;
    if (w.category_slug && !category_id) {
      throw new BadRequestException(
        `Category "${w.category_slug}" could not be found`,
      );
    }

    let productId: string;
    if (w.action === 'create') {
      const created = await tx.product.create({
        data: {
          tenant_id: tenantId,
          name: w.name,
          code: w.code,
          description: w.description ?? undefined,
          status: w.status ?? undefined,
          category_id,
          tags: w.tags ?? [],
          attributes: (w.attributes ?? {}) as Prisma.InputJsonValue,
          metadata: w.metadata as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      productId = created.id;
    } else {
      productId = w.product_id!;
      await tx.product.update({
        where: { id: productId },
        data: {
          name: w.name,
          description: w.description ?? undefined,
          status: w.status ?? undefined,
          category_id,
          tags: w.tags,
          attributes: w.attributes as Prisma.InputJsonValue | undefined,
          metadata: w.metadata as Prisma.InputJsonValue,
        },
      });
    }

    const lastSort = await tx.variant.count({
      where: { product_id: productId, deleted_at: null },
    });
    const sizeIds: Array<{
      size: ProductWrite['variants'][number]['sizes'][number];
      id: string;
    }> = [];

    let newVariant = 0;
    for (const v of w.variants) {
      let variantId: string;
      if (v.action === 'create') {
        const created = await tx.variant.create({
          data: {
            tenant_id: tenantId,
            product_id: productId,
            variant_type_id: v.variant_type_id,
            name: v.name,
            status: v.status ?? undefined,
            sort: lastSort + newVariant++,
            attributes: (v.attributes ?? {}) as Prisma.InputJsonValue,
            metadata: v.metadata as Prisma.InputJsonValue,
          },
          select: { id: true },
        });
        variantId = created.id;
      } else {
        variantId = v.variant_id!;
        await tx.variant.update({
          where: { id: variantId },
          data: {
            status: v.status ?? undefined,
            attributes: v.attributes as Prisma.InputJsonValue | undefined,
            metadata: v.metadata as Prisma.InputJsonValue,
          },
        });
      }

      const fresh = v.sizes.filter((s) => s.action === 'create');
      if (fresh.length) {
        const rows = await tx.size.createManyAndReturn({
          data: fresh.map((s) => ({
            tenant_id: tenantId,
            variant_id: variantId,
            label: s.label,
            sku: s.sku ?? null,
            unit: s.unit ?? undefined,
            sort: s.sort,
            attributes: (s.attributes ?? {}) as Prisma.InputJsonValue,
            metadata: { import: { id: importId } } as Prisma.InputJsonValue,
          })),
          select: { id: true, label: true },
        });
        const byLabel = new Map(rows.map((r) => [r.label, r.id]));
        for (const s of fresh)
          sizeIds.push({ size: s, id: byLabel.get(s.label)! });
      }
      for (const s of v.sizes.filter((x) => x.action === 'update')) {
        const data: Prisma.SizeUpdateInput = {};
        if (s.sku !== undefined) data.sku = s.sku;
        if (s.unit) data.unit = s.unit;
        if (s.attributes)
          data.attributes = s.attributes as Prisma.InputJsonValue;
        if (Object.keys(data).length)
          await tx.size.update({ where: { id: s.size_id! }, data });
        sizeIds.push({ size: s, id: s.size_id! });
      }
    }

    const barcodes = w.barcodes.map((b) => ({
      tenant_id: tenantId,
      product_id: productId,
      value: b.value,
      type: (b.type as BarcodeType | null | undefined) ?? undefined,
      is_primary: b.is_primary,
      metadata: (b.metadata ?? {}) as Prisma.InputJsonValue,
    }));
    if (barcodes.length) await tx.barcode.createMany({ data: barcodes });

    await this.writeStock(tx, tenantId, actor, importId, file, w, sizeIds);
    return productId;
  }

  private async writeStock(
    tx: Tx,
    tenantId: string,
    actor: AuthUser,
    importId: string,
    file: string | null,
    w: ProductWrite,
    sizeIds: Array<{
      size: ProductWrite['variants'][number]['sizes'][number];
      id: string;
    }>,
  ) {
    type Line = { size_id: string; quantity: string };
    const ins = new Map<string, { code: string; lines: Line[] }>();
    const sets = new Map<string, { code: string; lines: Line[] }>();
    const reorders: Array<{
      size_id: string;
      location_id: string;
      reorder_at: string;
    }> = [];

    for (const { size, id } of sizeIds) {
      for (const l of size.stock) {
        const bucket = l.action === 'in' ? ins : sets;
        const entry = bucket.get(l.location_id) ?? {
          code: l.location_code,
          lines: [],
        };
        entry.lines.push({ size_id: id, quantity: l.quantity });
        bucket.set(l.location_id, entry);
        if (l.reorder_at !== null) {
          reorders.push({
            size_id: id,
            location_id: l.location_id,
            reorder_at: l.reorder_at,
          });
        }
      }
    }

    const reason = file ? `Imported from ${file}` : 'Imported from Excel';
    for (const [locationId, { code, lines }] of ins) {
      const positive = lines.filter(
        (l) => !new Prisma.Decimal(l.quantity).isZero(),
      );
      if (!positive.length) continue;
      await this.stock.postIn(tx, {
        tenantId,
        actorId: actor.id,
        locationId,
        lines: positive,
        reference_type: IMPORT_REFERENCE,
        // One receipt per product and location, so a retried import posts nothing twice.
        reference_id: `${importId}:${w.index}:${code}`,
        reason,
      });
    }
    for (const [locationId, { lines }] of sets) {
      await this.stock.postCounts(tx, {
        tenantId,
        actorId: actor.id,
        locationId,
        lines: lines.map((l) => ({ size_id: l.size_id, counted: l.quantity })),
        reference_type: IMPORT_REFERENCE,
        reference_id: importId,
        reason,
      });
    }
    if (reorders.length)
      await this.stock.setReorderLevels(tx, tenantId, reorders);
  }
}

function toExisting(row: ProductRow): ExistingProduct {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    tags: row.tags,
    attributes: asObject(row.attributes),
    metadata: asObject(row.metadata),
    barcodes: row.barcodes,
    variants: row.variants.map((v) => ({
      id: v.id,
      name: v.name,
      variant_type_id: v.variant_type_id,
      attributes: asObject(v.attributes),
      metadata: asObject(v.metadata),
      sizes: v.sizes.map((s) => ({
        id: s.id,
        label: s.label,
        sku: s.sku,
        unit: s.unit,
        attributes: asObject(s.attributes),
      })),
    })),
  };
}

function asObject(value: Prisma.JsonValue): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** A message a person can act on, from an HTTP exception or a Prisma error. */
function describe(e: unknown): string {
  const err = e as {
    code?: string;
    meta?: { target?: unknown };
    getResponse?: () => unknown;
    message?: string;
  };
  if (err?.code === 'P2002') {
    const target = Array.isArray(err.meta?.target)
      ? err.meta!.target.join(', ')
      : String(err.meta?.target ?? '');
    return `Something in this product already exists${target ? ` (${target})` : ''}`;
  }
  if (typeof err?.getResponse === 'function') {
    const body = err.getResponse() as { message?: unknown } | string;
    if (typeof body === 'string') return body;
    const m = body?.message;
    if (Array.isArray(m)) return m.join(', ');
    if (typeof m === 'string') return m;
  }
  return err?.message ?? 'The product could not be written';
}
