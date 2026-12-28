import Link from "next/link"
import { SearchIcon } from "lucide-react"

import type { Order, OrderStatus } from "@/lib/orders/types"
import { ORDER_STATUSES } from "@/lib/orders/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Card, CardList, CardTop, MetaLine, TableWrap } from "@/components/shared/mobile"
import { EmptyRow, fmtMoney } from "@/components/inventory/primitives"
import { SelectField } from "@/components/inventory/select-field"
import { StatusBadge } from "@/components/commerce/status-badge"
import { formatDate } from "@/lib/format/date"

export function OrderFilters({
  q,
  status,
  minAmount,
  maxAmount,
}: {
  q?: string
  status?: OrderStatus
  minAmount?: string
  maxAmount?: string
}) {
  return (
    <form action="/orders" className="flex w-full flex-wrap items-center gap-2 lg:max-w-2xl">
      <div className="relative basis-full sm:flex-1 sm:basis-auto">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          name="q"
          defaultValue={q}
          placeholder="Search invoice or customer"
          className="pl-8"
          aria-label="Search orders"
        />
      </div>
      <SelectField
        name="status"
        defaultValue={status ?? ""}
        aria-label="Filter by status"
        className="w-32 flex-1 sm:w-40 sm:flex-none"
        options={[
          { value: "", label: "All statuses" },
          ...ORDER_STATUSES.map((s) => ({
            value: s,
            label: s.charAt(0) + s.slice(1).toLowerCase(),
          })),
        ]}
      />
      <Input
        name="min_amount"
        defaultValue={minAmount}
        inputMode="decimal"
        placeholder="Min ₹"
        className="w-20 flex-1 sm:w-24 sm:flex-none"
        aria-label="Minimum total"
      />
      <Input
        name="max_amount"
        defaultValue={maxAmount}
        inputMode="decimal"
        placeholder="Max ₹"
        className="w-20 flex-1 sm:w-24 sm:flex-none"
        aria-label="Maximum total"
      />
      <Button type="submit" variant="outline" className="rounded-full">
        Filter
      </Button>
    </form>
  )
}

export function OrdersTable({ items }: { items: Order[] }) {
  if (!items.length) {
    return <EmptyRow>No orders yet. Raise one to sell stock to a customer.</EmptyRow>
  }


  return (
    <>
      <CardList>
        {items.map((order) => (
          <Card key={order.id}>
            <CardTop>
              <div className="min-w-0">
                <Link
                  href={`/orders/${order.id}`}
                  className="font-mono text-sm font-medium hover:underline"
                >
                  {order.invoice_no}
                </Link>
                <p className="truncate text-sm">{order.customer?.name ?? "—"}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-mono font-medium tabular">
                  {fmtMoney(order.total_amount, order.currency)}
                </p>
                <div className="mt-1 flex justify-end">
                  <StatusBadge status={order.status} />
                </div>
              </div>
            </CardTop>

            <MetaLine
              items={[
                formatDate(order.order_date),
                `${order.items?.length ?? 0} ${(order.items?.length ?? 0) === 1 ? "line" : "lines"}`,
                order.customer?.phone ? (
                  <span key="p" className="font-mono">{order.customer.phone}</span>
                ) : null,
                order.stock_posted_at
                  ? "shipped"
                  : order.reserved_at
                    ? "stock held"
                    : null,
              ]}
            />
          </Card>
        ))}
      </CardList>

      <TableWrap>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Invoice</TableHead>
            <TableHead>Customer</TableHead>
            <TableHead>Date</TableHead>
            <TableHead className="text-right">Lines</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="pr-5 text-right">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((order) => (
            <TableRow key={order.id}>
              <TableCell className="pl-5">
                <Link
                  href={`/orders/${order.id}`}
                  className="font-mono text-sm font-medium hover:underline"
                >
                  {order.invoice_no}
                </Link>
                {order.reserved_at && !order.stock_posted_at ? (
                  <span className="block text-xs text-muted-foreground">stock held</span>
                ) : null}
                {order.stock_posted_at ? (
                  <span className="block text-xs text-muted-foreground">shipped</span>
                ) : null}
              </TableCell>
              <TableCell>
                <span className="block truncate">{order.customer?.name ?? "—"}</span>
                {order.customer?.phone ? (
                  <span className="block font-mono text-xs text-muted-foreground">
                    {order.customer.phone}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                {formatDate(order.order_date)}
              </TableCell>
              <TableCell className="text-right font-mono tabular">
                {order.items?.length ?? 0}
              </TableCell>
              <TableCell className="text-right font-mono tabular">
                {fmtMoney(order.total_amount, order.currency)}
              </TableCell>
              <TableCell className="pr-5 text-right">
                <StatusBadge status={order.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </TableWrap>
    </>
  )
}
