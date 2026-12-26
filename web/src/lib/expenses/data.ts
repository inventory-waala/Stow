import "server-only"
import { cache } from "react"

import { describeServiceError, type Loaded } from "@/lib/service-client"
import { requireToken } from "@/lib/inventory/data"
import { expenseApi, EXPENSE_SERVICE } from "./expense-service"

export const describeError = (err: unknown) =>
  describeServiceError(err, EXPENSE_SERVICE)

async function load<T>(fn: (token: string) => Promise<T>): Promise<Loaded<T>> {
  const token = await requireToken()
  try {
    return { ok: true, data: await fn(token) }
  } catch (err) {
    return { ok: false, error: describeError(err) }
  }
}

export const getExpenses = cache(
  (
    params: {
      q?: string
      category?: string
      payment_method?: string
      from?: string
      to?: string
    } = {}
  ) => load((t) => expenseApi.expenses(t, { ...params, limit: 100 }))
)

export const getExpenseCategories = cache(() =>
  load((t) => expenseApi.categories(t))
)
