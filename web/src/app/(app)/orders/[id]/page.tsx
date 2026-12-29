import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { OrderView } from "@/components/orders/sections"

// The invoice number replaces this once the order loads (see OrderView).
export const metadata = { title: "Order" }

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const { id } = await params

  return (
    <>
      <PageData preload={[["order", { id }], ["locations"]]} />
      <DataBoundary>
        <OrderView id={id} />
      </DataBoundary>
    </>
  )
}
