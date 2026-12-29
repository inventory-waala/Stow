import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { Panel } from "@/components/inventory/primitives"
import { LowStockSection, MovementsFallback, MovementsSection } from "@/components/inventory/sections"

export const metadata = { title: "Stock activity" }

export default function ActivityPage() {
  return (
    <>
      <PageData preload={[["movements", { limit: 100 }], ["low-stock"]]} />
      <PageHeader title="Stock activity" description="Every movement, newest first, plus anything below its reorder point." />

      <Panel title="Below reorder point" description="Variants whose available quantity is under the threshold you set.">
        <DataBoundary>
          <LowStockSection />
        </DataBoundary>
      </Panel>

      <DataBoundary fallback={<MovementsFallback />}>
        <MovementsSection />
      </DataBoundary>
    </>
  )
}
