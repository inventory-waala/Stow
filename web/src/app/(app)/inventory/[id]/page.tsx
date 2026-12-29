import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { ProductView } from "@/components/inventory/sections"

// The product's own name replaces this once it loads (see ProductView).
export const metadata = { title: "Product" }

export default async function ProductPage({ params }: PageProps<"/inventory/[id]">) {
  const { id } = await params

  return (
    <>
      <PageData
        preload={[
          ["product", { id }],
          ["variant-types"],
          ["locations"],
          ["movements", { product: id, limit: 30 }],
        ]}
      />
      <DataBoundary>
        <ProductView id={id} />
      </DataBoundary>
    </>
  )
}
