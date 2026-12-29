"use client"

import { useEffect } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"

import { useResource } from "@/lib/data/use-resource"
import { DataBoundary } from "@/components/data/data-boundary"
import { StowLoader } from "@/components/brand/stow-loader"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Card, CardList, CardTop, MetaLine, TableWrap } from "@/components/shared/mobile"
import { ExcelImportSheet } from "./excel-import-sheet"
import { LocationsList, NewLocationForm } from "./locations-panel"
import { MovementsTable } from "./movements-table"
import { NewProductSheet } from "./new-product-sheet"
import { EmptyRow, Panel, ServiceNotice, SizeText, fmtQty } from "./primitives"
import { ProductBarcodes } from "./product-barcodes"
import { ProductEditForm } from "./product-edit-form"
import { ProductSearch, ProductsTable, StatusPill } from "./products-table"
import { QuickStockSheet, ScanStockBox } from "./quick-stock-sheet"
import { VariantTypesList } from "./variant-types-panel"
import { VariantsPanel } from "./variants-panel"

/*
 * Browser-loaded sections of the inventory pages. Each reads its own data
 * with useResource and sits in a <DataBoundary> on its page, so the page
 * shows at once and each part fills in as its request returns.
 */

// ── /inventory ──────────────────────────────────────────────────────────────

export function InventoryActions({ query, model }: { query?: string; model: string }) {
  const products = useResource("products", { q: query })
  const variantTypes = useResource("variant-types")
  const locations = useResource("locations")
  // Only the Excel import needs these: it re-checks a merged multi-sheet
  // plan in the browser, which means resolving its category slugs there.
  const categories = useResource("categories")
  const items = products.ok ? products.data.items : []
  const locs = locations.ok ? locations.data : []
  const types = variantTypes.ok ? variantTypes.data : []

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ScanStockBox products={items} locations={locs} />
      <QuickStockSheet products={items} locations={locs} />
      <NewProductSheet variantTypes={types} locations={locs} />
      <ExcelImportSheet
        variantTypes={types}
        categories={categories.ok ? categories.data : []}
        locations={locs}
        model={model}
      />
    </div>
  )
}

export function ProductsSection({ query }: { query?: string }) {
  const products = useResource("products", { q: query })
  const locations = useResource("locations")

  if (!products.ok) return <ServiceNotice message={products.error} />
  return (
    <Panel
      title={query ? `Results for “${query}”` : "Products"}
      description={`${products.data.total} product${products.data.total === 1 ? "" : "s"}`}
      action={<ProductSearch q={query} />}
    >
      <ProductsTable items={products.data.items} locations={locations.ok ? locations.data : []} />
    </Panel>
  )
}

// ── /inventory/[id] ─────────────────────────────────────────────────────────

export function ProductView({ id }: { id: string }) {
  const product = useResource("product", { id })

  const name = product.ok ? product.data.name : null
  useEffect(() => {
    if (name) document.title = `${name} · Stow`
  }, [name])

  if (!product.ok) {
    if (/not found/i.test(product.error)) notFound()
    return <ServiceNotice message={product.error} />
  }
  const p = product.data

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.name}
            <StatusPill status={p.status} />
          </span>
        }
        description={
          <>
            {p.code ? <span className="font-mono">{p.code} · </span> : null}
            {fmtQty(p.stock.quantity)} on hand, {fmtQty(p.stock.available)} available
          </>
        }
        action={
          <Button variant="outline" className="rounded-full" nativeButton={false} render={<Link href="/inventory" />}>
            <ArrowLeftIcon className="size-4" strokeWidth={1.75} />
            All products
          </Button>
        }
      />

      <Panel title="Variants" description="Each variant lists what it comes in; prices and stock are tracked per line.">
        <DataBoundary>
          <ProductVariants id={id} />
        </DataBoundary>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Recent activity" description="Latest stock movements for this product.">
          <DataBoundary>
            <ProductMovements id={id} />
          </DataBoundary>
        </Panel>
        <div className="space-y-6">
          <Panel
            title="Barcodes"
            description="The codes printed on this article. Scanning one lands here, then you pick the size."
          >
            <ProductBarcodes productId={p.id} barcodes={p.barcodes} />
          </Panel>
          <Panel title="Details" description="Name, code, tags and any properties you want to record.">
            <ProductEditForm product={p} />
          </Panel>
        </div>
      </div>
    </>
  )
}

function ProductVariants({ id }: { id: string }) {
  const product = useResource("product", { id })
  const variantTypes = useResource("variant-types")
  const locations = useResource("locations")
  if (!product.ok) return null
  return (
    <VariantsPanel
      product={product.data}
      variantTypes={variantTypes.ok ? variantTypes.data : []}
      locations={locations.ok ? locations.data : []}
    />
  )
}

function ProductMovements({ id }: { id: string }) {
  const movements = useResource("movements", { product: id, limit: 30 })
  if (!movements.ok) return <ServiceNotice message={movements.error} />
  return <MovementsTable items={movements.data.items} showProduct={false} />
}

// ── /inventory/activity ─────────────────────────────────────────────────────

export function LowStockSection() {
  const low = useResource("low-stock")

  if (!low.ok) return <ServiceNotice message={low.error} />
  if (!low.data.items.length) return <EmptyRow>Nothing is below its reorder point.</EmptyRow>

  return (
    <>
      <CardList>
        {low.data.items.map((l) => (
          <Card key={l.id}>
            <CardTop>
              <div className="min-w-0">
                <Link
                  href={`/inventory/${l.size.variant.product.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {l.size.variant.product.name}
                </Link>
                <div className="text-xs text-muted-foreground">
                  <SizeText size={l.size} />
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-medium tabular text-destructive">
                  {fmtQty(Number(l.quantity) - Number(l.reserved))}
                </p>
                <p className="text-[11px] text-muted-foreground">available</p>
              </div>
            </CardTop>
            <MetaLine items={[l.location.name, `reorder at ${fmtQty(l.reorder_at)}`]} />
          </Card>
        ))}
      </CardList>

      <TableWrap>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Item</TableHead>
              <TableHead>Location</TableHead>
              <TableHead className="text-right">Available</TableHead>
              <TableHead className="pr-5 text-right">Reorder at</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {low.data.items.map((l) => (
              <TableRow key={l.id} className="border-border/70">
                <TableCell className="pl-5">
                  <Link href={`/inventory/${l.size.variant.product.id}`} className="underline-offset-4 hover:underline">
                    {l.size.variant.product.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    <SizeText size={l.size} />
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{l.location.name}</TableCell>
                <TableCell className="text-right font-medium tabular text-destructive">
                  {fmtQty(Number(l.quantity) - Number(l.reserved))}
                </TableCell>
                <TableCell className="pr-5 text-right tabular">{fmtQty(l.reorder_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableWrap>
    </>
  )
}

export function MovementsSection() {
  const movements = useResource("movements", { limit: 100 })
  return (
    <Panel title="Movements" description={movements.ok ? `${movements.data.total} recorded` : undefined}>
      {!movements.ok ? <ServiceNotice message={movements.error} /> : <MovementsTable items={movements.data.items} />}
    </Panel>
  )
}

/** Stands in for the Movements panel while its count is unknown. */
export function MovementsFallback() {
  return (
    <Panel title="Movements">
      <StowLoader />
    </Panel>
  )
}

// ── /inventory/locations ────────────────────────────────────────────────────

export function LocationsSection() {
  const locations = useResource("locations")
  if (!locations.ok) return <ServiceNotice message={locations.error} />
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Panel title="Your locations" description="Movements default to the starred location when none is chosen.">
        <LocationsList locations={locations.data} />
      </Panel>
      <Panel title="New location" description="A second warehouse, a zone inside one, or a shelf.">
        <NewLocationForm locations={locations.data} />
      </Panel>
    </div>
  )
}

// ── /inventory/variant-types ────────────────────────────────────────────────

export function VariantTypesSection() {
  const types = useResource("variant-types")
  if (!types.ok) return <ServiceNotice message={types.error} />
  return (
    <Panel title="Your variant types" description={`${types.data.length} defined · click one to edit`}>
      <VariantTypesList types={types.data} />
    </Panel>
  )
}
