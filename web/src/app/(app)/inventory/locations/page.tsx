import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { LocationsSection } from "@/components/inventory/sections"

export const metadata = { title: "Locations" }

export default function LocationsPage() {
  return (
    <>
      <PageData preload={[["locations"]]} />
      <PageHeader
        title="Locations"
        description="Warehouses, stores, shelves and bins. Nest them as deep as you need; stock is tracked per variant per location."
      />
      <DataBoundary>
        <LocationsSection />
      </DataBoundary>
    </>
  )
}
