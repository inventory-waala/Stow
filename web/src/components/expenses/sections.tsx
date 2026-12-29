"use client"

import { useResource } from "@/lib/data/use-resource"
import { Panel, ServiceNotice, fmtMoney } from "@/components/inventory/primitives"
import { ExpensesTable, NewExpenseSheet } from "./expenses-panel"

/*
 * Browser-loaded sections of /expenses; see components/inventory/sections.tsx.
 */

export function NewExpenseAction() {
  const suppliers = useResource("suppliers")
  const categories = useResource("expense-categories")
  return (
    <NewExpenseSheet
      suppliers={suppliers.ok ? suppliers.data.items : []}
      categories={categories.ok ? categories.data : []}
    />
  )
}

export function ExpensesSection() {
  const expenses = useResource("expenses")
  if (!expenses.ok) return <ServiceNotice message={expenses.error} />
  return (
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
  )
}
