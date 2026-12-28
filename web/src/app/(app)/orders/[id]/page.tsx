import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"

import { getOrder } from "@/lib/orders/data"
import { getLocations } from "@/lib/inventory/data"
import { PageHeader } from "@/components/layout/page-header"
import { fmtMoney, Panel, ServiceNotice } from "@/components/inventory/primitives"
import { LineItemsTable } from "@/components/commerce/line-items-table"
import { StatusBadge } from "@/components/commerce/status-badge"
import { OrderStatusActions, StockActions } from "@/components/orders/order-actions"
import { RepriceBox } from "@/components/orders/reprice-box"
import { IS_REPRICEABLE } from "@/lib/orders/types"
import { formatDate } from "@/lib/format/date"

export async function generateMetadata({ params }: PageProps<"/orders/[id]">) {
  const { id } = await params
  const order = await getOrder(id)
  return { title: order.ok ? order.data.invoice_no : "Order" }
}

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const { id } = await params
  const [order, locations] = await Promise.all([getOrder(id), getLocations()])

  if (!order.ok) {
    return (
      <>
        <PageHeader title="Order" description="" />
        <ServiceNotice message={order.error} />
      </>
    )
  }

  const o = order.data
  if (!o?.id) notFound()
  const currency = o.currency || "INR"

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            <span className="font-mono">{o.invoice_no}</span>
            <StatusBadge status={o.status} />
          </span>
        }
        description={`${o.customer?.name ?? "Unknown customer"} · ${formatDate(o.order_date)}`}
        action={
          <Link
            href="/orders"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" />
            All orders
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel
          title="Lines"
          description={`${o.items.length} line${o.items.length === 1 ? "" : "s"}`}
        >
          <LineItemsTable
            currency={currency}
            rateLabel="Rate"
            items={o.items.map((item) => ({
              id: item.id,
              product_name: item.product_name,
              variant_name: item.variant_name,
              size_label: item.size_label,
              sku: item.sku,
              quantity: item.quantity,
              rate: item.rate,
              discount_type: item.discount_type,
              discount: item.discount,
              total: item.total,
            }))}
          />

          <dl className="space-y-1.5 border-t border-border/70 p-5 text-sm">
            <Figure label="Subtotal" value={fmtMoney(o.subtotal, currency)} />
            {/* Each rung prints by its own name, in the order it applied. */}
            {o.deductions?.map((d) => (
              <Figure
                key={d.id}
                label={d.basis === "PERCENT" ? `${d.label} (${trim(d.value)}%)` : d.label}
                value={`− ${fmtMoney(d.amount, currency)}`}
              />
            ))}
            <Figure label="Taxable" value={fmtMoney(o.taxable_amount, currency)} />
            {Number(o.cgst) ? (
              <Figure label={`CGST (${trim(o.cgst_rate)}%)`} value={fmtMoney(o.cgst, currency)} />
            ) : null}
            {Number(o.sgst) ? (
              <Figure label={`SGST (${trim(o.sgst_rate)}%)`} value={fmtMoney(o.sgst, currency)} />
            ) : null}
            {Number(o.igst) ? (
              <Figure label={`IGST (${trim(o.igst_rate)}%)`} value={fmtMoney(o.igst, currency)} />
            ) : null}
            {Number(o.round_off) ? (
              <Figure label="Round off" value={fmtMoney(o.round_off, currency)} />
            ) : null}
            <div className="mt-2 border-t border-border/70 pt-2">
              <Figure label="Total" value={fmtMoney(o.total_amount, currency)} strong />
            </div>
          </dl>
        </Panel>

        <div className="space-y-4">
          {/* Pricing comes before stock in the workflow, so it comes first on
              the page while the order is still open to it. */}
          {IS_REPRICEABLE.includes(o.status) && !o.reserved_at ? (
            <Panel
              title="Review figures"
              description="Settle discounts and tax before approving"
            >
              <div className="px-5 pb-5">
                <RepriceBox order={o} />
              </div>
            </Panel>
          ) : null}

          <Panel title="Stock">
            <div className="px-5 pb-5">
              <StockActions order={o} locations={locations.ok ? locations.data : []} />
            </div>
          </Panel>

          <Panel title="Status">
            <div className="px-5 pb-5">
              <OrderStatusActions order={o} />
            </div>
          </Panel>

          {o.notes || o.remarks ? (
            <Panel title="Notes">
              <div className="space-y-2 px-5 pb-5 text-sm text-muted-foreground">
                {o.notes ? <p>{o.notes}</p> : null}
                {o.remarks ? <p>{o.remarks}</p> : null}
              </div>
            </Panel>
          ) : null}

          <Panel title="Customer">
            <dl className="space-y-1.5 px-5 pb-5 text-sm">
              <Figure label="Name" value={o.customer?.name ?? "—"} />
              {o.customer?.gstin ? <Figure label="GSTIN" value={o.customer.gstin} /> : null}
              {o.customer?.phone ? <Figure label="Phone" value={o.customer.phone} /> : null}
              {o.customer?.state ? <Figure label="State" value={o.customer.state} /> : null}
            </dl>
          </Panel>
        </div>
      </div>
    </>
  )
}

/** "18.0000" → "18" so a whole rate reads cleanly in a label. */
function trim(rate: string): string {
  const n = Number(rate)
  return Number.isFinite(n) ? String(n) : rate
}

function Figure({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? "font-medium" : "text-muted-foreground"}>{label}</dt>
      <dd className={`font-mono tabular ${strong ? "text-base font-medium" : ""}`}>{value}</dd>
    </div>
  )
}
