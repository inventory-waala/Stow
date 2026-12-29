import type { OrderStatus } from "@/lib/orders/types"
import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { StowLoader } from "@/components/brand/stow-loader"
import { PageHeader } from "@/components/layout/page-header"
import { NewOrderAction, OrdersSection, type OrderFilterValues } from "@/components/orders/sections"

export const metadata = { title: "Orders" }

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const { q, status, min_amount, max_amount } = await searchParams
  const pick = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined)
  const filters: OrderFilterValues = {
    q: pick(q),
    status: pick(status) as OrderStatus | undefined,
    min_amount: pick(min_amount),
    max_amount: pick(max_amount),
  }

  return (
    <>
      <PageData preload={[["orders", { ...filters }], ["customers"], ["products"], ["locations"]]} />
      <PageHeader
        title="Orders"
        description="Customer invoices, and the stock they take out."
        action={
          <DataBoundary fallback={<StowLoader variant="inline" />}>
            <NewOrderAction />
          </DataBoundary>
        }
      />
      <DataBoundary>
        <OrdersSection filters={filters} />
      </DataBoundary>
    </>
  )
}
