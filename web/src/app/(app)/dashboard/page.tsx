import { AttentionList } from "@/components/dashboard/attention-list"
import { DashboardGreeting } from "@/components/dashboard/greeting"
import { MovementChart } from "@/components/dashboard/movement-chart"
import { RecentOrders } from "@/components/dashboard/recent-orders"
import { Stats } from "@/components/dashboard/stats"
import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"

export const metadata = { title: "Dashboard" }

// Numbers here are placeholders until inventory/order services exist; see
// components/dashboard/data.ts. Only the greeting loads data.
export default function DashboardPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["me"]]} />
      <PageBoundary>
        <DashboardGreeting />
        <Stats />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <MovementChart />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <AttentionList />
          </div>
        </div>
        <RecentOrders />
      </PageBoundary>
    </div>
  )
}
