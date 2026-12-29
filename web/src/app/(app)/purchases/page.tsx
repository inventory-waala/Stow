import type { PurchaseStatus } from "@/lib/purchases/types"
import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { StowLoader } from "@/components/brand/stow-loader"
import { PageHeader } from "@/components/layout/page-header"
import {
  NewPurchaseAction,
  PurchasesSection,
  type PurchaseFilterValues,
} from "@/components/purchases/sections"

export const metadata = { title: "Purchases" }

export default async function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  const { q, status, min_amount, max_amount } = await searchParams
  const pick = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined)
  const filters: PurchaseFilterValues = {
    q: pick(q),
    status: pick(status) as PurchaseStatus | undefined,
    min_amount: pick(min_amount),
    max_amount: pick(max_amount),
  }

  return (
    <>
      <PageData preload={[["purchases", { ...filters }], ["suppliers"], ["products"], ["locations"]]} />
      <PageHeader
        title="Purchases"
        description="Supplier invoices, and the stock they bring in."
        action={
          <DataBoundary fallback={<StowLoader variant="inline" />}>
            <NewPurchaseAction />
          </DataBoundary>
        }
      />
      <DataBoundary>
        <PurchasesSection filters={filters} />
      </DataBoundary>
    </>
  )
}
