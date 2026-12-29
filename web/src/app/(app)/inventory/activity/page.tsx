import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { Panel } from "@/components/inventory/primitives"
import { LowStockSection, MovementsSection } from "@/components/inventory/sections"

export const metadata = { title: "Stock activity" }

export default function ActivityPage() {
  return (
    <>
      <PageData preload={[["movements", { limit: 100 }], ["low-stock"]]} />
      <PageBoundary>
        <PageHeader title="Stock activity" description="Every movement, newest first, plus anything below its reorder point." />

        <Panel title="Below reorder point" description="Variants whose available quantity is under the threshold you set.">
          <LowStockSection />
        </Panel>

        <MovementsSection />
      </PageBoundary>
    </>
  )
}
