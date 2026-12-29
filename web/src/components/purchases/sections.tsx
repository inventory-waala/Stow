"use client"

import { useEffect } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"

import { useResource } from "@/lib/data/use-resource"
import type { PurchaseStatus } from "@/lib/purchases/types"
import { formatDate } from "@/lib/format/date"
import { DataBoundary } from "@/components/data/data-boundary"
import { PageHeader } from "@/components/layout/page-header"
import { fmtMoney, Panel, ServiceNotice } from "@/components/inventory/primitives"
import { LineItemsTable } from "@/components/commerce/line-items-table"
import { StatusBadge } from "@/components/commerce/status-badge"
import { SummaryStrip } from "@/components/commerce/summary-strip"
import { Figure, trimRate } from "@/components/commerce/figure"
import { NewPurchaseDialog } from "./new-purchase-dialog"
import { ReceiveBox, StatusActions } from "./purchase-actions"
import { PurchaseFilters, PurchasesTable } from "./purchases-table"
import { SuppliersTable } from "./suppliers-panel"

/*
 * Browser-loaded sections of the purchase pages; see components/inventory/sections.tsx.
 */

export interface PurchaseFilterValues {
  q?: string
  status?: PurchaseStatus
  min_amount?: string
  max_amount?: string
}

// ── /purchases ──────────────────────────────────────────────────────────────

export function NewPurchaseAction() {
  const suppliers = useResource("suppliers")
  const products = useResource("products")
  const locations = useResource("locations")
  return (
    <NewPurchaseDialog
      suppliers={suppliers.ok ? suppliers.data.items : []}
      products={products.ok ? products.data.items : []}
      locations={locations.ok ? locations.data : []}
    />
  )
}

export function PurchasesSection({ filters }: { filters: PurchaseFilterValues }) {
  const purchases = useResource("purchases", { ...filters })
  const suppliers = useResource("suppliers")
  const { q, status, min_amount, max_amount } = filters

  return (
    <>
      {!suppliers.ok ? <ServiceNotice message={suppliers.error} /> : null}

      {purchases.ok ? <SummaryStrip summary={purchases.data.summary} label="Purchased" /> : null}

      {/* Five controls are too many for the panel header, which would squeeze
          the title; they get their own row. */}
      {purchases.ok ? (
        <PurchaseFilters q={q} status={status} minAmount={min_amount} maxAmount={max_amount} />
      ) : null}

      {!purchases.ok ? (
        <ServiceNotice message={purchases.error} />
      ) : (
        <Panel
          title={q || status || min_amount || max_amount ? "Matching purchase orders" : "Purchase orders"}
          description={`${purchases.data.total} order${purchases.data.total === 1 ? "" : "s"}`}
        >
          <PurchasesTable items={purchases.data.items} />
        </Panel>
      )}

      {suppliers.ok && !suppliers.data.items.length ? (
        <p className="text-sm text-muted-foreground">
          Add a supplier first — a purchase order always has one.{" "}
          <Link href="/suppliers" className="underline underline-offset-4">
            Manage suppliers
          </Link>
          .
        </p>
      ) : null}
    </>
  )
}

// ── /purchases/[id] ─────────────────────────────────────────────────────────

export function PurchaseView({ id }: { id: string }) {
  const purchase = useResource("purchase", { id })

  const invoice = purchase.ok ? purchase.data?.invoice_no : null
  useEffect(() => {
    if (invoice) document.title = `${invoice} · Stow`
  }, [invoice])

  if (!purchase.ok) {
    return (
      <>
        <PageHeader title="Purchase order" description="" />
        <ServiceNotice message={purchase.error} />
      </>
    )
  }

  const po = purchase.data
  if (!po?.id) notFound()
  const currency = po.currency || "INR"

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            <span className="font-mono">{po.invoice_no}</span>
            <StatusBadge status={po.status} />
          </span>
        }
        description={`${po.supplier?.name ?? "Unknown supplier"} · ${formatDate(po.order_date)}`}
        action={
          <Link
            href="/purchases"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" />
            All purchases
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Lines" description={`${po.items.length} line${po.items.length === 1 ? "" : "s"}`}>
          <LineItemsTable
            currency={currency}
            rateLabel="Unit price"
            items={po.items.map((item) => ({
              id: item.id,
              product_name: item.product_name,
              variant_name: item.variant_name,
              size_label: item.size_label,
              sku: item.sku,
              quantity: item.quantity,
              rate: item.unit_price,
              discount_type: item.discount_type,
              discount: item.discount,
              total: item.total_price,
            }))}
          />

          <dl className="space-y-1.5 border-t border-border/70 p-5 text-sm">
            <Figure label="Subtotal" value={fmtMoney(po.subtotal, currency)} />
            {/* Each rung prints by its own name, in the order it applied. */}
            {po.deductions?.map((d) => (
              <Figure
                key={d.id}
                label={d.basis === "PERCENT" ? `${d.label} (${trimRate(d.value)}%)` : d.label}
                value={`− ${fmtMoney(d.amount, currency)}`}
              />
            ))}
            <Figure label="Taxable" value={fmtMoney(po.taxable_amount, currency)} />
            {Number(po.cgst) ? (
              <Figure label={`CGST (${trimRate(po.cgst_rate)}%)`} value={fmtMoney(po.cgst, currency)} />
            ) : null}
            {Number(po.sgst) ? (
              <Figure label={`SGST (${trimRate(po.sgst_rate)}%)`} value={fmtMoney(po.sgst, currency)} />
            ) : null}
            {Number(po.igst) ? (
              <Figure label={`IGST (${trimRate(po.igst_rate)}%)`} value={fmtMoney(po.igst, currency)} />
            ) : null}
            {Number(po.round_off) ? (
              <Figure label="Round off" value={fmtMoney(po.round_off, currency)} />
            ) : null}
            <div className="mt-2 border-t border-border/70 pt-2">
              <Figure label="Total" value={fmtMoney(po.total_amount, currency)} strong />
            </div>
          </dl>
        </Panel>

        <div className="space-y-4">
          <Panel title="Receive stock">
            <div className="px-5 pb-5">
              <DataBoundary>
                <PurchaseReceive id={id} />
              </DataBoundary>
            </div>
          </Panel>

          <Panel title="Status">
            <div className="px-5 pb-5">
              <StatusActions purchase={po} />
            </div>
          </Panel>

          {po.notes || po.remarks ? (
            <Panel title="Notes">
              <div className="space-y-2 px-5 pb-5 text-sm text-muted-foreground">
                {po.notes ? <p>{po.notes}</p> : null}
                {po.remarks ? <p>{po.remarks}</p> : null}
              </div>
            </Panel>
          ) : null}

          <Panel title="Supplier">
            <dl className="space-y-1.5 px-5 pb-5 text-sm">
              <Figure label="Name" value={po.supplier?.name ?? "—"} />
              {po.supplier?.gstin ? <Figure label="GSTIN" value={po.supplier.gstin} /> : null}
              {po.supplier?.phone ? <Figure label="Phone" value={po.supplier.phone} /> : null}
              {po.supplier?.state ? <Figure label="State" value={po.supplier.state} /> : null}
            </dl>
          </Panel>
        </div>
      </div>
    </>
  )
}

function PurchaseReceive({ id }: { id: string }) {
  const purchase = useResource("purchase", { id })
  const locations = useResource("locations")
  if (!purchase.ok || !purchase.data?.id) return null
  return <ReceiveBox purchase={purchase.data} locations={locations.ok ? locations.data : []} />
}

// ── /suppliers ──────────────────────────────────────────────────────────────

export function SuppliersSection() {
  const suppliers = useResource("suppliers")
  if (!suppliers.ok) return <ServiceNotice message={suppliers.error} />
  return (
    <Panel
      title="Suppliers"
      description={`${suppliers.data.total} supplier${suppliers.data.total === 1 ? "" : "s"}`}
    >
      <SuppliersTable items={suppliers.data.items} />
    </Panel>
  )
}
