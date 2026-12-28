import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { rethrowPrisma } from '../../common/prisma-errors';
import { dec, str } from '../../common/money';
import {
  CreateExpenseDto,
  ListExpensesDto,
  UpdateExpenseDto,
} from './dto/expense.dto';
import { Prisma } from '../../../generated/prisma/client';

const EXPENSE_INCLUDE = {
  supplier: { select: { id: true, name: true } },
} satisfies Prisma.ExpenseInclude;

type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof EXPENSE_INCLUDE }>;

@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, query: ListExpensesDto) {
    const where: Prisma.ExpenseWhereInput = {
      tenant_id: tenantId,
      deleted_at: null,
      ...(query.category ? { category: query.category } : {}),
      ...(query.payment_method
        ? { payment_method: query.payment_method }
        : {}),
      ...(query.supplier ? { supplier_id: query.supplier } : {}),
      ...(query.from || query.to
        ? {
            expense_date: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(query.min_amount || query.max_amount
        ? {
            total_amount: {
              ...(query.min_amount ? { gte: query.min_amount } : {}),
              ...(query.max_amount ? { lte: query.max_amount } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { category: { contains: query.q, mode: 'insensitive' } },
              { description: { contains: query.q, mode: 'insensitive' } },
              { reference_no: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const [rows, total, grouped] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        orderBy: [{ expense_date: 'desc' }, { created_at: 'desc' }],
        take: limit,
        skip: offset,
        include: EXPENSE_INCLUDE,
      }),
      this.prisma.expense.count({ where }),
      // Aggregated over the whole filtered set rather than this page, so the
      // header figure does not shrink as you page through it.
      this.prisma.expense.groupBy({
        by: ['category'],
        where,
        _count: { _all: true },
        _sum: { total_amount: true },
      }),
    ]);

    return {
      items: rows.map(serialize),
      total,
      limit,
      offset,
      summary: summarise(total, grouped),
    };
  }

  async get(tenantId: string, id: string) {
    return serialize(await this.findOrFail(tenantId, id));
  }

  async create(
    tenantId: string,
    userId: string | undefined,
    dto: CreateExpenseDto,
  ) {
    await this.assertSupplier(tenantId, dto.supplier_id);
    try {
      const created = await this.prisma.expense.create({
        data: {
          ...this.writable(dto),
          tenant_id: tenantId,
          created_by: userId,
        },
        include: EXPENSE_INCLUDE,
      });
      return serialize(created);
    } catch (error) {
      rethrowPrisma(error, 'Expense');
    }
  }

  async update(tenantId: string, id: string, dto: UpdateExpenseDto) {
    const current = await this.findOrFail(tenantId, id);
    if (dto.supplier_id !== undefined) {
      await this.assertSupplier(tenantId, dto.supplier_id);
    }

    // A PATCH may send one tax field and leave the rest alone, so the total has
    // to be recomputed from the merged record rather than from the body.
    const merged = {
      amount: dto.amount ?? current.amount.toString(),
      cgst: dto.cgst ?? current.cgst.toString(),
      sgst: dto.sgst ?? current.sgst.toString(),
      igst: dto.igst ?? current.igst.toString(),
    };

    try {
      const updated = await this.prisma.expense.update({
        where: { id },
        data: {
          ...(dto.expense_date
            ? { expense_date: new Date(dto.expense_date) }
            : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.payment_method !== undefined
            ? { payment_method: dto.payment_method }
            : {}),
          ...(dto.reference_no !== undefined
            ? { reference_no: dto.reference_no }
            : {}),
          ...(dto.supplier_id !== undefined
            ? { supplier_id: dto.supplier_id || null }
            : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
          ...totals(merged),
        },
        include: EXPENSE_INCLUDE,
      });
      return serialize(updated);
    } catch (error) {
      rethrowPrisma(error, 'Expense');
    }
  }

  /**
   * Soft delete, matching suppliers and purchase orders. An expense is a
   * posted figure, so removing the row outright would silently change what a
   * past period totalled.
   */
  async remove(tenantId: string, id: string) {
    await this.findOrFail(tenantId, id);
    await this.prisma.expense.update({
      where: { id },
      data: { deleted_at: new Date() },
    });
    return { id, deleted: true };
  }

  /** The distinct cost heads this tenant has used, for suggesting categories. */
  async categories(tenantId: string) {
    const rows = await this.prisma.expense.groupBy({
      by: ['category'],
      where: { tenant_id: tenantId, deleted_at: null },
      _count: { _all: true },
      orderBy: { _count: { category: 'desc' } },
      take: 50,
    });
    return rows.map((r) => ({ category: r.category, count: r._count._all }));
  }

  private async findOrFail(tenantId: string, id: string): Promise<ExpenseRow> {
    const expense = await this.prisma.expense.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: EXPENSE_INCLUDE,
    });
    if (!expense) throw new NotFoundException('Expense not found');
    return expense;
  }

  /**
   * A payee has to belong to this tenant. Checked here rather than left to the
   * foreign key, which only knows the supplier exists, not whose it is.
   */
  private async assertSupplier(tenantId: string, supplierId?: string) {
    if (!supplierId) return;
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, tenant_id: tenantId, deleted_at: null },
      select: { id: true },
    });
    if (!supplier) throw new BadRequestException('Supplier not found');
  }

  private writable(dto: CreateExpenseDto) {
    return {
      expense_date: new Date(dto.expense_date),
      category: dto.category,
      description: dto.description,
      payment_method: dto.payment_method,
      reference_no: dto.reference_no,
      supplier_id: dto.supplier_id || null,
      notes: dto.notes,
      currency: dto.currency,
      ...totals(dto),
    };
  }
}

/**
 * `total_amount` is always derived, never accepted from the client: the stored
 * figure has to equal the sum of its parts for a period total to mean anything.
 * With no tax entered it is simply the amount.
 */
function totals(input: {
  amount?: string;
  cgst?: string;
  sgst?: string;
  igst?: string;
}) {
  const amount = dec(input.amount);
  const cgst = dec(input.cgst);
  const sgst = dec(input.sgst);
  const igst = dec(input.igst);
  return {
    amount: str(amount),
    cgst: str(cgst),
    sgst: str(sgst),
    igst: str(igst),
    total_amount: str(amount.add(cgst).add(sgst).add(igst)),
  };
}

/** Decimals leave as strings so JSON never loses precision. */
function serialize(row: ExpenseRow) {
  return {
    ...row,
    amount: str(dec(row.amount.toString())),
    cgst: str(dec(row.cgst.toString())),
    sgst: str(dec(row.sgst.toString())),
    igst: str(dec(row.igst.toString())),
    total_amount: str(dec(row.total_amount.toString())),
  };
}

function summarise(
  total: number,
  grouped: Array<{
    category: string;
    _count: { _all: number };
    _sum: { total_amount: any };
  }>,
) {
  const by_category: Record<string, { count: number; total_amount: string }> =
    {};
  let sum = dec(0);
  for (const row of grouped) {
    const amount = dec(row._sum.total_amount?.toString());
    sum = sum.add(amount);
    by_category[row.category] = {
      count: row._count._all,
      total_amount: str(amount),
    };
  }
  return { count: total, total_amount: str(sum), by_category };
}
