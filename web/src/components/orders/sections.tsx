"use client"

import { useEffect } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"

import { useResource } from "@/lib/data/use-resource"
import { IS_REPRICEABLE, type OrderStatus } from "@/lib/orders/types"
import { formatDate } from "@/lib/format/date"
import { DataBoundary } from "@/components/data/data-boundary"
import { PageHeader } from "@/components/layout/page-header"
import { fmtMoney, Panel, ServiceNotice } from "@/components/inventory/primitives"
import { LineItemsTable } from "@/components/commerce/line-items-table"
import { StatusBadge } from "@/components/commerce/status-badge"
import { SummaryStrip } from "@/components/commerce/summary-strip"
import { Figure, trimRate } from "@/components/commerce/figure"
import { CustomersTable } from "./customers-panel"
import { NewOrderDialog } from "./new-order-dialog"
import { OrderStatusActions, StockActions } from "./order-actions"
import { OrderFilters, OrdersTable } from "./orders-table"
import { RepriceBox } from "./reprice-box"

/*
 * Browser-loaded sections of the order pages; see components/inventory/sections.tsx.
 */

export interface OrderFilterValues {
  q?: string
  status?: OrderStatus
  min_amount?: string
  max_amount?: string
}

// ── /orders ─────────────────────────────────────────────────────────────────

export function NewOrderAction() {
  const customers = useResource("customers")
  const products = useResource("products")
  const locations = useResource("locations")
  return (
    <NewOrderDialog
      customers={customers.ok ? customers.data.items : []}
      products={products.ok ? products.data.items : []}
      locations={locations.ok ? locations.data : []}
    />
  )
}

export function OrdersSection({ filters }: { filters: OrderFilterValues }) {
  const orders = useResource("orders", { ...filters })
  const customers = useResource("customers")
  const { q, status, min_amount, max_amount } = filters

  return (
    <>
      {!customers.ok ? <ServiceNotice message={customers.error} /> : null}

      {orders.ok ? <SummaryStrip summary={orders.data.summary} label="Sold" /> : null}

      {orders.ok ? (
        <OrderFilters q={q} status={status} minAmount={min_amount} maxAmount={max_amount} />
      ) : null}

      {!orders.ok ? (
        <ServiceNotice message={orders.error} />
      ) : (
        <Panel
          title={q || status || min_amount || max_amount ? "Matching orders" : "Orders"}
          description={`${orders.data.total} order${orders.data.total === 1 ? "" : "s"}`}
        >
          <OrdersTable items={orders.data.items} />
        </Panel>
      )}

      {customers.ok && !customers.data.items.length ? (
        <p className="text-sm text-muted-foreground">
          Add a customer first — an order always has one.{" "}
          <Link href="/customers" className="underline underline-offset-4">
            Manage customers
          </Link>
          .
        </p>
      ) : null}
    </>
  )
}

// ── /orders/[id] ────────────────────────────────────────────────────────────

export function OrderView({ id }: { id: string }) {
  const order = useResource("order", { id })

  const invoice = order.ok ? order.data?.invoice_no : null
  useEffect(() => {
    if (invoice) document.title = `${invoice} · Stow`
  }, [invoice])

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
        <Panel title="Lines" description={`${o.items.length} line${o.items.length === 1 ? "" : "s"}`}>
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
                label={d.basis === "PERCENT" ? `${d.label} (${trimRate(d.value)}%)` : d.label}
                value={`− ${fmtMoney(d.amount, currency)}`}
              />
            ))}
            <Figure label="Taxable" value={fmtMoney(o.taxable_amount, currency)} />
            {Number(o.cgst) ? (
              <Figure label={`CGST (${trimRate(o.cgst_rate)}%)`} value={fmtMoney(o.cgst, currency)} />
            ) : null}
            {Number(o.sgst) ? (
              <Figure label={`SGST (${trimRate(o.sgst_rate)}%)`} value={fmtMoney(o.sgst, currency)} />
            ) : null}
            {Number(o.igst) ? (
              <Figure label={`IGST (${trimRate(o.igst_rate)}%)`} value={fmtMoney(o.igst, currency)} />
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
            <Panel title="Review figures" description="Settle discounts and tax before approving">
              <div className="px-5 pb-5">
                <RepriceBox order={o} />
              </div>
            </Panel>
          ) : null}

          <Panel title="Stock">
            <div className="px-5 pb-5">
              <DataBoundary>
                <OrderStock id={id} />
              </DataBoundary>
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

function OrderStock({ id }: { id: string }) {
  const order = useResource("order", { id })
  const locations = useResource("locations")
  if (!order.ok || !order.data?.id) return null
  return <StockActions order={order.data} locations={locations.ok ? locations.data : []} />
}

// ── /customers ──────────────────────────────────────────────────────────────

export function CustomersSection() {
  const customers = useResource("customers")
  if (!customers.ok) return <ServiceNotice message={customers.error} />
  return (
    <Panel
      title="Customers"
      description={`${customers.data.total} customer${customers.data.total === 1 ? "" : "s"}`}
    >
      <CustomersTable items={customers.data.items} />
    </Panel>
  )
}
