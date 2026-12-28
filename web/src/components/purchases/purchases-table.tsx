import Link from "next/link"
import { SearchIcon } from "lucide-react"

import type { PurchaseOrder, PurchaseStatus } from "@/lib/purchases/types"
import { PURCHASE_STATUSES } from "@/lib/purchases/types"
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

export function PurchaseFilters({
  q,
  status,
  minAmount,
  maxAmount,
}: {
  q?: string
  status?: PurchaseStatus
  minAmount?: string
  maxAmount?: string
}) {
  return (
    <form action="/purchases" className="flex w-full flex-wrap items-center gap-2 lg:max-w-2xl">
      <div className="relative basis-full sm:flex-1 sm:basis-auto">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          name="q"
          defaultValue={q}
          placeholder="Search invoice or supplier"
          className="pl-8"
          aria-label="Search purchase orders"
        />
      </div>
      {/* SelectField posts through a hidden input, so the form stays a plain
          GET submit while the popup follows the theme instead of the OS. */}
      <SelectField
        name="status"
        defaultValue={status ?? ""}
        aria-label="Filter by status"
        className="w-32 flex-1 sm:w-40 sm:flex-none"
        options={[
          { value: "", label: "All statuses" },
          ...PURCHASE_STATUSES.map((s) => ({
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

export function PurchasesTable({ items }: { items: PurchaseOrder[] }) {
  if (!items.length) {
    return (
      <EmptyRow>
        No purchase orders yet. Raise one to bring stock in against a supplier invoice.
      </EmptyRow>
    )
  }


  return (
    <>
      <CardList>
        {items.map((po) => (
          <Card key={po.id}>
            <CardTop>
              <div className="min-w-0">
                <Link
                  href={`/purchases/${po.id}`}
                  className="font-mono text-sm font-medium hover:underline"
                >
                  {po.invoice_no}
                </Link>
                <p className="truncate text-sm">{po.supplier?.name ?? "—"}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-mono font-medium tabular">
                  {fmtMoney(po.total_amount, po.currency)}
                </p>
                <div className="mt-1 flex justify-end">
                  <StatusBadge status={po.status} />
                </div>
              </div>
            </CardTop>

            <MetaLine
              items={[
                formatDate(po.order_date),
                `${po.items?.length ?? 0} ${(po.items?.length ?? 0) === 1 ? "line" : "lines"}`,
                po.supplier?.gstin ? (
                  <span key="g" className="font-mono">{po.supplier.gstin}</span>
                ) : null,
                po.stock_posted_at ? "in stock" : null,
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
            <TableHead>Supplier</TableHead>
            <TableHead>Date</TableHead>
            <TableHead className="text-right">Lines</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="pr-5 text-right">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((po) => (
            <TableRow key={po.id}>
              <TableCell className="pl-5">
                <Link
                  href={`/purchases/${po.id}`}
                  className="font-mono text-sm font-medium hover:underline"
                >
                  {po.invoice_no}
                </Link>
                {po.stock_posted_at ? (
                  <span className="block text-xs text-muted-foreground">in stock</span>
                ) : null}
              </TableCell>
              <TableCell>
                <span className="block truncate">{po.supplier?.name ?? "—"}</span>
                {po.supplier?.gstin ? (
                  <span className="block font-mono text-xs text-muted-foreground">
                    {po.supplier.gstin}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                {formatDate(po.order_date)}
              </TableCell>
              <TableCell className="text-right font-mono tabular">
                {po.items?.length ?? 0}
              </TableCell>
              <TableCell className="text-right font-mono tabular">
                {fmtMoney(po.total_amount, po.currency)}
              </TableCell>
              <TableCell className="pr-5 text-right">
                <StatusBadge status={po.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </TableWrap>
    </>
  )
}
