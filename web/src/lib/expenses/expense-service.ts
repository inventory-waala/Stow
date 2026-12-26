import "server-only"

import { qs, serviceRequest } from "@/lib/service-client"
import { VENDOR_SERVICE_URL } from "@/lib/purchases/vendor-service"
import type { Expense, ExpenseCategory, ExpensePage } from "./types"

/**
 * Expenses live in vendor-service alongside suppliers and purchase orders —
 * everything the business pays out. The base URL is shared with the purchases
 * client rather than redeclared.
 */
export const EXPENSE_SERVICE = {
  name: "Vendor service",
  port: 3003,
  permission: "purchasing",
}

const request = <T>(token: string, path: string, init?: RequestInit) =>
  serviceRequest<T>(VENDOR_SERVICE_URL, token, path, init)

export interface NewExpense {
  expense_date: string
  category: string
  amount: string
  cgst?: string
  sgst?: string
  igst?: string
  payment_method?: string
  reference_no?: string
  supplier_id?: string
  description?: string
  notes?: string
}

export const expenseApi = {
  expenses: (
    token: string,
    params: {
      q?: string
      category?: string
      payment_method?: string
      supplier?: string
      from?: string
      to?: string
      limit?: number
    } = {}
  ) => request<ExpensePage>(token, `/expenses${qs(params)}`),

  expense: (token: string, id: string) =>
    request<Expense>(token, `/expenses/${id}`),

  categories: (token: string) =>
    request<ExpenseCategory[]>(token, "/expenses/categories"),

  createExpense: (token: string, body: NewExpense) =>
    request<Expense>(token, "/expenses", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateExpense: (token: string, id: string, body: Partial<NewExpense>) =>
    request<Expense>(token, `/expenses/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  deleteExpense: (token: string, id: string) =>
    request<{ id: string }>(token, `/expenses/${id}`, { method: "DELETE" }),
}
