import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { ExpensesSection, NewExpenseAction } from "@/components/expenses/sections"

export const metadata = { title: "Expenses" }

export default function ExpensesPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["expenses"], ["suppliers"], ["expense-categories"]]} />
      <PageBoundary>
        <PageHeader
          title="Expenses"
          description="What the business spends outside stock."
          action={<NewExpenseAction />}
        />
        <ExpensesSection />
      </PageBoundary>
    </div>
  )
}
