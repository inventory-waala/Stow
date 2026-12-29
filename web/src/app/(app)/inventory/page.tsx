import { configuredModel } from "@/lib/inventory/import/provider"
import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { StowLoader } from "@/components/brand/stow-loader"
import { PageHeader } from "@/components/layout/page-header"
import { InventoryActions, ProductsSection } from "@/components/inventory/sections"

export const metadata = { title: "Inventory" }

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const { q } = await searchParams
  const query = typeof q === "string" ? q : undefined

  return (
    <>
      <PageData preload={[["products", { q: query }], ["variant-types"], ["locations"], ["categories"]]} />
      <PageHeader
        title="Inventory"
        description="Products, their variants, and stock per size."
        action={
          <DataBoundary fallback={<StowLoader variant="inline" />}>
            <InventoryActions query={query} model={configuredModel()} />
          </DataBoundary>
        }
      />
      <DataBoundary>
        <ProductsSection query={query} />
      </DataBoundary>
    </>
  )
}
