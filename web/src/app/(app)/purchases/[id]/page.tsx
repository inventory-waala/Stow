import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { PurchaseView } from "@/components/purchases/sections"

// The invoice number replaces this once the purchase loads (see PurchaseView).
export const metadata = { title: "Purchase order" }

export default async function PurchasePage({ params }: PageProps<"/purchases/[id]">) {
  const { id } = await params

  return (
    <>
      <PageData preload={[["purchase", { id }], ["locations"]]} />
      <DataBoundary>
        <PurchaseView id={id} />
      </DataBoundary>
    </>
  )
}
