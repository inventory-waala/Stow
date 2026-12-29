import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { StowLoader } from "@/components/brand/stow-loader"
import { PageHeader } from "@/components/layout/page-header"
import { ExpensesSection, NewExpenseAction } from "@/components/expenses/sections"

export const metadata = { title: "Expenses" }

export default function ExpensesPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["expenses"], ["suppliers"], ["expense-categories"]]} />
      <PageHeader
        title="Expenses"
        description="What the business spends outside stock."
        action={
          <DataBoundary fallback={<StowLoader variant="inline" />}>
            <NewExpenseAction />
          </DataBoundary>
        }
      />
      <DataBoundary>
        <ExpensesSection />
      </DataBoundary>
    </div>
  )
}
