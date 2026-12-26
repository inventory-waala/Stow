import { getExpenses, getExpenseCategories } from "@/lib/expenses/data"
import { getSuppliers } from "@/lib/purchases/data"
import { PageHeader } from "@/components/layout/page-header"
import { Panel, ServiceNotice, fmtMoney } from "@/components/inventory/primitives"
import { ExpensesTable, NewExpenseSheet } from "@/components/expenses/expenses-panel"

export const metadata = { title: "Expenses" }

export default async function ExpensesPage() {
  const [expenses, suppliers, categories] = await Promise.all([
    getExpenses(),
    getSuppliers(),
    getExpenseCategories(),
  ])

  return (
    <div className="grid gap-6 *:min-w-0">
      <PageHeader
        title="Expenses"
        description="What the business spends outside stock."
        action={
          <NewExpenseSheet
            suppliers={suppliers.ok ? suppliers.data.items : []}
            categories={categories.ok ? categories.data : []}
          />
        }
      />

      {!expenses.ok ? (
        <ServiceNotice message={expenses.error} />
      ) : (
        <Panel
          title="Expenses"
          // The summary is aggregated over the whole filtered set server-side,
          // so this figure does not change as the table pages.
          description={`${expenses.data.summary.count} expense${
            expenses.data.summary.count === 1 ? "" : "s"
          } · ${fmtMoney(expenses.data.summary.total_amount)}`}
        >
          <ExpensesTable items={expenses.data.items} />
        </Panel>
      )}
    </div>
  )
}
