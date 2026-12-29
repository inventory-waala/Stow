import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { NewSupplierSheet } from "@/components/purchases/suppliers-panel"
import { SuppliersSection } from "@/components/purchases/sections"

export const metadata = { title: "Suppliers" }

export default function SuppliersPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["suppliers"]]} />
      <PageBoundary>
        <PageHeader
          title="Suppliers"
          description="Who you buy from, and their tax identity."
          action={<NewSupplierSheet />}
        />
        <SuppliersSection />
      </PageBoundary>
    </div>
  )
}
