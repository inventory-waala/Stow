import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { OrderView } from "@/components/orders/sections"

// The invoice number replaces this once the order loads (see OrderView).
export const metadata = { title: "Order" }

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const { id } = await params

  return (
    <>
      <PageData preload={[["order", { id }], ["locations"]]} />
      <PageBoundary>
        <OrderView id={id} />
      </PageBoundary>
    </>
  )
}
