import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client';

const D = Prisma.Decimal;

export interface StockTotals {
  quantity: string;
  reserved: string;
  available: string;
}

const ZERO: StockTotals = { quantity: '0', reserved: '0', available: '0' };

/**
 * Sums stock_levels per size. Decimals are returned as strings so the JSON
 * response carries exact values; the caller never does arithmetic on them.
 */
export async function summarizeStock(
  prisma: PrismaService,
  sizeIds: string[],
): Promise<Map<string, StockTotals>> {
  const out = new Map<string, StockTotals>();
  if (sizeIds.length === 0) return out;

  const rows = await prisma.stockLevel.groupBy({
    by: ['size_id'],
    where: { size_id: { in: sizeIds } },
    _sum: { quantity: true, reserved: true },
  });
  for (const r of rows) {
    const quantity = new D(r._sum.quantity ?? 0);
    const reserved = new D(r._sum.reserved ?? 0);
    out.set(r.size_id, {
      quantity: quantity.toString(),
      reserved: reserved.toString(),
      available: quantity.minus(reserved).toString(),
    });
  }
  return out;
}

export function totalsFor(
  map: Map<string, StockTotals>,
  sizeId: string,
): StockTotals {
  return map.get(sizeId) ?? ZERO;
}

/** Adds up per-size totals into a variant- or product-level total. */
export function sumTotals(list: StockTotals[]): StockTotals {
  // Decimal, not Number: Decimal(18,4) sums must not pick up float error.
  let q = new D(0);
  let r = new D(0);
  for (const t of list) {
    q = q.plus(t.quantity);
    r = r.plus(t.reserved);
  }
  return { quantity: q.toString(), reserved: r.toString(), available: q.minus(r).toString() };
}
