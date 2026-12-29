import { configuredModel } from "@/lib/inventory/import/provider"
import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { InventoryActions, ProductsSection } from "@/components/inventory/sections"

export const metadata = { title: "Inventory" }

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const { q } = await searchParams
  const query = typeof q === "string" ? q : undefined

  return (
    <>
      <PageData preload={[["products", { q: query }], ["variant-types"], ["locations"], ["categories"]]} />
      <PageBoundary>
        <PageHeader
          title="Inventory"
          description="Products, their variants, and stock per size."
          action={<InventoryActions query={query} model={configuredModel()} />}
        />
        <ProductsSection query={query} />
      </PageBoundary>
    </>
  )
}
