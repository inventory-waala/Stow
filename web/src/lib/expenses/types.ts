export type PaymentMethod = "CASH" | "BANK" | "UPI" | "CARD" | "CHEQUE" | "OTHER"

export const PAYMENT_METHODS: PaymentMethod[] = [
  "CASH",
  "BANK",
  "UPI",
  "CARD",
  "CHEQUE",
  "OTHER",
]

/**
 * Cost heads offered in the form. Only suggestions — `category` is free text on
 * the server, and anything a tenant has used already is merged into this list.
 */
export const SUGGESTED_CATEGORIES = [
  "Rent",
  "Salaries",
  "Electricity",
  "Freight",
  "Packaging",
  "Internet & phone",
  "Repairs",
  "Office supplies",
  "Professional fees",
  "Marketing",
  "Bank charges",
  "Travel",
]

export interface Expense {
  id: string
  expense_date: string
  category: string
  description: string | null
  /** Decimal strings, so no precision is lost in transit. */
  amount: string
  cgst: string
  sgst: string
  igst: string
  total_amount: string
  currency: string
  payment_method: PaymentMethod
  reference_no: string | null
  supplier_id: string | null
  notes: string | null
  created_at: string
  supplier?: { id: string; name: string } | null
}

/** Totals for the whole filtered set, not just the page being shown. */
export interface ExpenseSummary {
  count: number
  total_amount: string
  by_category: Record<string, { count: number; total_amount: string }>
}

export interface ExpensePage {
  items: Expense[]
  total: number
  limit: number
  offset: number
  summary: ExpenseSummary
}

export interface ExpenseCategory {
  category: string
  count: number
}
