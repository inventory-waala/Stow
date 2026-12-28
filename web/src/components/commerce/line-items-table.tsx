import { fmtMoney, fmtQty } from "@/components/inventory/primitives"
import { Card, CardList, CardTop, Stat, StatGrid, TableWrap } from "@/components/shared/mobile"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

/**
 * One saved line of an order or a purchase order — the read-only view, not the
 * editor in `line-items.tsx`. The two sides' differing field names are
 * resolved by the caller: an order has `rate`/`total`, a purchase order
 * `unit_price`/`total_price`, and nothing else about a line differs.
 */
export type LineItemRow = {
  id: string
  product_name: string
  variant_name: string
  size_label?: string | null
  sku?: string | null
  quantity: string | number
  /** Per-unit price. Headed "Rate" on an order, "Unit price" on a purchase. */
  rate: string | null
  discount_type: string
  discount: string | number | null
  total: string | null
}

/** "Navy · M · 1001-NAVY-M" — the line's identity under its product name. */
function lineSubtitle(item: LineItemRow) {
  return (
    item.variant_name +
    (item.size_label && item.size_label !== "Default" ? ` · ${item.size_label}` : "") +
    (item.sku ? ` · ${item.sku}` : "")
  )
}

function discountText(item: LineItemRow, currency: string) {
  if (item.discount_type === "NONE") return "—"
  if (item.discount_type === "PERCENT") return `${Number(item.discount)}%`
  return fmtMoney(String(item.discount ?? ""), currency)
}

/**
 * The lines of an order or purchase order: cards on phones, the five-column
 * table above. Four money columns squeezed onto a 390px screen wrap
 * mid-amount, which is the one place a reader must not have to guess.
 */
export function LineItemsTable({
  items,
  currency,
  rateLabel,
}: {
  items: LineItemRow[]
  currency: string
  /** "Rate" for a sales order, "Unit price" for a purchase order. */
  rateLabel: string
}) {
  return (
    <>
      <CardList>
        {items.map((item) => (
          <Card key={item.id} className="space-y-2.5">
            <CardTop>
              <div className="min-w-0">
                <p className="font-medium">{item.product_name}</p>
                <p className="text-xs text-muted-foreground">{lineSubtitle(item)}</p>
              </div>
              <p className="shrink-0 font-mono font-medium tabular">
                {fmtMoney(item.total, currency)}
              </p>
            </CardTop>

            <StatGrid cols={3}>
              <Stat label="Qty" value={fmtQty(item.quantity)} />
              <Stat label={rateLabel} value={fmtMoney(item.rate, currency)} />
              <Stat label="Discount" value={discountText(item, currency)} />
            </StatGrid>
          </Card>
        ))}
      </CardList>

      <TableWrap>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Item</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">{rateLabel}</TableHead>
              <TableHead className="text-right">Discount</TableHead>
              <TableHead className="pr-5 text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="pl-5">
                  <span className="block font-medium">{item.product_name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {lineSubtitle(item)}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono tabular">
                  {fmtQty(item.quantity)}
                </TableCell>
                <TableCell className="text-right font-mono tabular">
                  {fmtMoney(item.rate, currency)}
                </TableCell>
                <TableCell className="text-right font-mono tabular">
                  {discountText(item, currency)}
                </TableCell>
                <TableCell className="pr-5 text-right font-mono tabular">
                  {fmtMoney(item.total, currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableWrap>
    </>
  )
}
