import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { NewSupplierSheet } from "@/components/purchases/suppliers-panel"
import { SuppliersSection } from "@/components/purchases/sections"

export const metadata = { title: "Suppliers" }

export default function SuppliersPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["suppliers"]]} />
      <PageHeader
        title="Suppliers"
        description="Who you buy from, and their tax identity."
        action={<NewSupplierSheet />}
      />
      <DataBoundary>
        <SuppliersSection />
      </DataBoundary>
    </div>
  )
}
