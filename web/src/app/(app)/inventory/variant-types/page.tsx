import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { NewVariantTypeButton } from "@/components/inventory/variant-types-panel"
import { VariantTypesSection } from "@/components/inventory/sections"

export const metadata = { title: "Variant types" }

export default function VariantTypesPage() {
  return (
    <>
      <PageData preload={[["variant-types"]]} />
      <PageHeader
        title="Variant types"
        description="What a variant records, and which of its fields — size, capacity, pack, shade — splits its stock into separately priced lines."
        action={<NewVariantTypeButton />}
      />
      <DataBoundary>
        <VariantTypesSection />
      </DataBoundary>
    </>
  )
}
