import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { rethrowPrisma } from '../../common/prisma-errors';
import {
  StockTotals,
  summarizeStock,
  sumTotals,
  totalsFor,
} from '../../common/stock-summary';
import { Page } from '../../common/dto/pagination.dto';
import { ProductSchemaService } from './product-schema.service';
import { StockService } from '../stock/stock.service';
import { AuthUser } from '../../auth/auth-user';
import {
  CreateBarcodeDto,
  CreateProductDto,
  ListProductsDto,
  UpdateProductDto,
} from './dto/product.dto';
import { CreateSizeDto, CreateVariantDto } from '../variants/dto/variant.dto';
import { Prisma, VariantType } from '../../../generated/prisma/client';

/**
 * Upper bound on stock units created in one product request. Keeps the
 * create transaction short; larger catalogues should be imported in batches.
 */
export const MAX_SIZES_PER_PRODUCT = 1000;

const listInclude = {
  category: { select: { id: true, slug: true, name: true } },
  // Printed on the article, so they hang off the product rather than off
  // each size. `is_primary` first: that is the code on the label.
  barcodes: { select: { value: true, is_primary: true }, orderBy: { is_primary: 'desc' } },
  variants: {
    where: { deleted_at: null },
    select: {
      id: true,
      name: true,
      sizes: {
        where: { deleted_at: null },
        orderBy: [{ sort: 'asc' }, { created_at: 'asc' }],
        select: {
          id: true,
          label: true,
          sku: true,
          unit: true,
          sell_price: true,
          currency: true,
        },
      },
    },
  },
} satisfies Prisma.ProductInclude;

export const variantTypeSelect = {
  id: true,
  key: true,
  name: true,
  axis_key: true,
  attribute_schema: true,
  updated_at: true,
} satisfies Prisma.VariantTypeSelect;

export const sizeInclude = {
  stock: {
    include: { location: { select: { id: true, code: true, name: true } } },
  },
} satisfies Prisma.SizeInclude;

const detailInclude = {
  category: { select: { id: true, slug: true, name: true } },
  barcodes: { orderBy: { is_primary: 'desc' } },
  variants: {
    where: { deleted_at: null },
    orderBy: [{ sort: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
    include: {
      variant_type: { select: variantTypeSelect },
      sizes: {
        where: { deleted_at: null },
        orderBy: [{ sort: 'asc' }, { created_at: 'asc' }],
        include: sizeInclude,
      },
    },
  },
} satisfies Prisma.ProductInclude;

/** Attaches per-size and per-variant stock totals to variants that carry their sizes. */
export function withStock<
  S extends { id: string },
  V extends { sizes: S[] },
>(totals: Map<string, StockTotals>, variants: V[]) {
  return variants.map((v) => {
    const sizes = v.sizes.map((s) => ({ ...s, stock_totals: totalsFor(totals, s.id) }));
    return { ...v, sizes, stock_totals: sumTotals(sizes.map((s) => s.stock_totals)) };
  });
}

interface PlannedVariant {
  dto: CreateVariantDto;
  typeId: string | null;
  sizes: CreateSizeDto[];
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schema: ProductSchemaService,
    private readonly stock: StockService,
  ) {}

  async list(tenantId: string, q: ListProductsDto): Promise<Page<any>> {
    const where: Prisma.ProductWhereInput = {
      tenant_id: tenantId,
      deleted_at: null,
      ...(q.status ? { status: q.status } : {}),
      ...(q.category ? { category_id: q.category } : {}),
      ...(q.tag ? { tags: { has: q.tag } } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { code: { contains: q.q, mode: 'insensitive' } },
              // A scanned code names the product itself.
              { barcodes: { some: { value: q.q } } },
              {
                variants: {
                  some: {
                    deleted_at: null,
                    OR: [
                      { name: { contains: q.q, mode: 'insensitive' } },
                      {
                        sizes: {
                          some: { deleted_at: null, sku: { contains: q.q, mode: 'insensitive' } },
                        },
                      },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };
    if (q.attr && Object.keys(q.attr).length) {
      where.AND = Object.entries(q.attr).map(([key, value]) => ({
        attributes: { path: [key], equals: coerce(value) },
      }));
    }

    const limit = q.limit ?? 50;
    const offset = q.offset ?? 0;
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: listInclude,
        orderBy: { updated_at: 'desc' },
        take: limit,
        skip: offset,
      }),
    ]);

    const totals = await summarizeStock(
      this.prisma,
      rows.flatMap((p) => p.variants.flatMap((v) => v.sizes.map((s) => s.id))),
    );
    const items = rows.map((p) => {
      const variants = withStock(totals, p.variants);
      return {
        ...p,
        variants,
        variant_count: variants.length,
        size_count: variants.reduce((n, v) => n + v.sizes.length, 0),
        stock: sumTotals(variants.map((v) => v.stock_totals)),
      };
    });
    return { items, total, limit, offset };
  }

  async get(tenantId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: detailInclude,
    });
    if (!product) throw new NotFoundException('Product not found');

    const totals = await summarizeStock(
      this.prisma,
      product.variants.flatMap((v) => v.sizes.map((s) => s.id)),
    );
    const variants = withStock(totals, product.variants).map((v) => ({
      ...v,
      variant_type: v.variant_type ? this.schema.presentType(v.variant_type) : null,
    }));
    return {
      ...product,
      variants,
      stock: sumTotals(variants.map((v) => v.stock_totals)),
    };
  }

  /**
   * Creates the product, its variants, sizes and barcodes, and posts any
   * opening stock, all in one transaction. Rows are written with one
   * createMany per table rather than Prisma's nested create, which inserts
   * every variant, size and barcode with its own statement.
   *
   * With `minimal`, returns `{ id }` instead of re-reading the full product.
   */
  async create(
    tenantId: string,
    dto: CreateProductDto,
    actor?: AuthUser,
    minimal = false,
  ) {
    if (dto.category_id) await this.assertCategory(tenantId, dto.category_id);

    const names = new Set<string>();
    for (const v of dto.variants) {
      if (names.has(v.name)) {
        throw new BadRequestException(`Variant "${v.name}" is listed twice`);
      }
      names.add(v.name);
    }
    const sizeCount = dto.variants.reduce((n, v) => n + Math.max(1, v.sizes?.length ?? 0), 0);
    if (sizeCount > MAX_SIZES_PER_PRODUCT) {
      throw new BadRequestException(
        `A product can be created with at most ${MAX_SIZES_PER_PRODUCT} sizes at once (got ${sizeCount})`,
      );
    }

    const types = await this.schema.resolveVariantTypes(
      tenantId,
      dto.variants.map((v) => v.variant_type_id),
    );
    const planned = dto.variants.map((v) =>
      this.planVariant(v, v.variant_type_id ? types.get(v.variant_type_id)! : null),
    );

    const hasOpening = planned.some((v) =>
      v.sizes.some((s) => s.opening_stock && !new Prisma.Decimal(s.opening_stock).isZero()),
    );
    const locationId = hasOpening
      ? await this.stock.resolveLocation(tenantId, dto.location_id)
      : undefined;

    let id: string;
    try {
      id = await this.prisma.$transaction(
        async (tx) => {
          const product = await tx.product.create({
            data: {
              tenant_id: tenantId,
              name: dto.name,
              code: dto.code,
              description: dto.description,
              status: dto.status,
              category_id: dto.category_id,
              tags: dto.tags ?? [],
              attributes: (dto.attributes ?? {}) as Prisma.InputJsonValue,
              metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
            },
            select: { id: true },
          });

          const variants = await tx.variant.createManyAndReturn({
            data: planned.map((v, i) => ({
              tenant_id: tenantId,
              product_id: product.id,
              variant_type_id: v.typeId,
              name: v.dto.name,
              status: v.dto.status,
              supplier_id: v.dto.supplier_id,
              sort: i,
              attributes: (v.dto.attributes ?? {}) as Prisma.InputJsonValue,
              metadata: (v.dto.metadata ?? {}) as Prisma.InputJsonValue,
            })),
            select: { id: true, name: true },
          });
          const variantId = new Map(variants.map((v) => [v.name, v.id]));

          const sizes = await tx.size.createManyAndReturn({
            data: planned.flatMap((v) =>
              v.sizes.map((s, i) => ({
                ...sizeCreateInput(tenantId, s, i),
                variant_id: variantId.get(v.dto.name)!,
              })),
            ),
            select: { id: true, variant_id: true, label: true },
          });
          const sizeId = new Map(sizes.map((s) => [`${s.variant_id}\u0000${s.label}`, s.id]));
          const idOf = (v: PlannedVariant, s: CreateSizeDto) =>
            sizeId.get(`${variantId.get(v.dto.name)}\u0000${s.label}`)!;

          const barcodes = (dto.barcodes ?? []).map((b, i) => ({
            tenant_id: tenantId,
            product_id: product.id,
            value: b.value,
            type: b.type,
            is_primary: b.is_primary ?? i === 0,
            metadata: (b.metadata ?? {}) as Prisma.InputJsonValue,
          }));
          if (barcodes.length) await tx.barcode.createMany({ data: barcodes });

          if (locationId) {
            const lines = planned.flatMap((v) =>
              v.sizes
                .filter((s) => s.opening_stock && !new Prisma.Decimal(s.opening_stock).isZero())
                .map((s) => ({ size_id: idOf(v, s), quantity: s.opening_stock! })),
            );
            await this.stock.postIn(tx, {
              tenantId,
              actorId: actor?.id,
              locationId,
              lines,
              reference_type: 'opening_stock',
              reference_id: product.id,
              reason: 'Opening stock',
            });
          }
          return product.id;
        },
        { timeout: 15_000 },
      );
    } catch (e) {
      rethrowPrisma(e, 'Product');
    }
    return minimal ? { id } : this.get(tenantId, id);
  }

  /** Checks one incoming variant against its type and resolves its sizes. */
  private planVariant(
    v: CreateVariantDto,
    vtype: VariantType | null,
  ): PlannedVariant {
    this.schema.assertVariantAttributes(vtype, v.attributes);
    const given = v.sizes ?? [];
    const labels = this.schema.resolveSizeLabels(vtype, given.map((s) => s.label));
    // A single-unit variant may still carry prices/sku/stock on its one size.
    const sizes: CreateSizeDto[] = labels.map((label, i) => ({ ...(given[i] ?? {}), label }));
    return { dto: v, typeId: vtype?.id ?? null, sizes };
  }

  /**
   * Validates one incoming variant against its own variant type and returns
   * the nested create input (variant + sizes + barcodes). Shared with the
   * variants module so both write paths enforce the same rules.
   */
  async prepareVariant(
    tenantId: string,
    v: CreateVariantDto,
    sort: number,
  ): Promise<Prisma.VariantCreateWithoutProductInput> {
    if (v.sizes?.some((s) => s.opening_stock !== undefined)) {
      throw new BadRequestException(
        'opening_stock is only taken when creating a product; post an IN movement instead',
      );
    }
    const vtype = await this.schema.resolveVariantType(tenantId, v.variant_type_id);
    this.schema.assertVariantAttributes(vtype, v.attributes);
    const given = v.sizes ?? [];
    const labels = this.schema.resolveSizeLabels(vtype, given.map((s) => s.label));
    // A single-unit variant may still carry prices/sku on its one size.
    const sizes: CreateSizeDto[] = labels.map((label, i) => ({ ...(given[i] ?? {}), label }));
    return {
      tenant_id: tenantId,
      name: v.name,
      status: v.status,
      supplier_id: v.supplier_id,
      sort,
      attributes: (v.attributes ?? {}) as Prisma.InputJsonValue,
      metadata: (v.metadata ?? {}) as Prisma.InputJsonValue,
      variant_type: vtype ? { connect: { id: vtype.id } } : undefined,
      sizes: { create: sizes.map((s, i) => sizeCreateInput(tenantId, s, i)) },
    };
  }

  async update(tenantId: string, id: string, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
    });
    if (!existing) throw new NotFoundException('Product not found');
    if (dto.category_id) await this.assertCategory(tenantId, dto.category_id);

    try {
      await this.prisma.product.update({
        where: { id },
        data: {
          name: dto.name,
          code: dto.code,
          description: dto.description,
          status: dto.status,
          category_id: dto.category_id,
          tags: dto.tags,
          attributes: dto.attributes as Prisma.InputJsonValue,
          metadata: dto.metadata as Prisma.InputJsonValue,
        },
      });
    } catch (e) {
      rethrowPrisma(e, 'Product');
    }
    return this.get(tenantId, id);
  }

  /** Soft delete; stock rows are kept so the ledger stays auditable. */
  async remove(tenantId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.size.updateMany({
        where: { variant: { product_id: id }, deleted_at: null },
        data: { deleted_at: now },
      }),
      this.prisma.variant.updateMany({
        where: { product_id: id, deleted_at: null },
        data: { deleted_at: now, status: 'ARCHIVED' },
      }),
      this.prisma.product.update({
        where: { id },
        data: { deleted_at: now, status: 'ARCHIVED' },
      }),
    ]);
    return { id };
  }

  // ── Barcodes ─────────────────────────────────────────────────────────────

  /**
   * Scan path: resolve a scanned value to the article it is printed on. The
   * whole product comes back, variants and sizes included, because a code
   * names the article and the operator still has to say which size was in
   * their hand.
   */
  async lookupByBarcode(tenantId: string, value: string) {
    const barcode = await this.prisma.barcode.findFirst({
      where: { tenant_id: tenantId, value, product: { deleted_at: null } },
      select: { product_id: true },
    });
    if (!barcode) throw new NotFoundException('No product has this barcode');
    return this.get(tenantId, barcode.product_id);
  }

  async addBarcode(tenantId: string, productId: string, dto: CreateBarcodeDto) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenant_id: tenantId, deleted_at: null },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Only one code is the one on the label.
        if (dto.is_primary) {
          await tx.barcode.updateMany({
            where: { product_id: productId, is_primary: true },
            data: { is_primary: false },
          });
        }
        const count = await tx.barcode.count({ where: { product_id: productId } });
        return tx.barcode.create({
          data: {
            tenant_id: tenantId,
            product_id: productId,
            value: dto.value,
            type: dto.type,
            is_primary: dto.is_primary ?? count === 0,
            metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
          },
        });
      });
    } catch (e) {
      rethrowPrisma(e, 'Barcode');
    }
  }

  async removeBarcode(tenantId: string, barcodeId: string) {
    const b = await this.prisma.barcode.findFirst({
      where: { id: barcodeId, tenant_id: tenantId },
    });
    if (!b) throw new NotFoundException('Barcode not found');
    await this.prisma.barcode.delete({ where: { id: barcodeId } });
    return { id: barcodeId };
  }

  private async assertCategory(tenantId: string, categoryId: string) {
    const c = await this.prisma.category.findFirst({
      where: { id: categoryId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!c) throw new NotFoundException('Category not found');
  }
}

/** Shared by product / variant create (nested) and size create. */
export function sizeCreateInput(
  tenantId: string,
  s: CreateSizeDto,
  sort: number,
): Prisma.SizeCreateWithoutVariantInput {
  return {
    tenant_id: tenantId,
    label: s.label!,
    sku: s.sku,
    cost_price: s.cost_price,
    sell_price: s.sell_price,
    currency: s.currency,
    unit: s.unit,
    sort: s.sort ?? sort,
    attributes: (s.attributes ?? {}) as Prisma.InputJsonValue,
    metadata: (s.metadata ?? {}) as Prisma.InputJsonValue,
  };
}

/** Query-string values arrive as strings; match numbers/booleans stored as such too. */
function coerce(value: string): string | number | boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}
