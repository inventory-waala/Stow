import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { NewCustomerSheet } from "@/components/orders/customers-panel"
import { CustomersSection } from "@/components/orders/sections"

export const metadata = { title: "Customers" }

export default function CustomersPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["customers"]]} />
      <PageHeader
        title="Customers"
        description="Who you sell to, and their tax identity."
        action={<NewCustomerSheet />}
      />
      <DataBoundary>
        <CustomersSection />
      </DataBoundary>
    </div>
  )
}
