import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { LocationsSection } from "@/components/inventory/sections"

export const metadata = { title: "Locations" }

export default function LocationsPage() {
  return (
    <>
      <PageData preload={[["locations"]]} />
      <PageBoundary>
        <PageHeader
          title="Locations"
          description="Warehouses, stores, shelves and bins. Nest them as deep as you need; stock is tracked per variant per location."
        />
        <LocationsSection />
      </PageBoundary>
    </>
  )
}
