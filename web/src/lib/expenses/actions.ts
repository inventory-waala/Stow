"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { requireToken } from "@/lib/inventory/data"
import { describeError } from "./data"
import { expenseApi } from "./expense-service"
import { PAYMENT_METHODS } from "./types"

export type ActionState =
  | { error?: string; field?: string; success?: string; id?: string }
  | undefined

const optionalStr = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((v) => v || undefined)

/** Matches Decimal(18, 4) on the server; blank becomes undefined, not zero. */
const optionalDecimal = z
  .string()
  .trim()
  .regex(/^\d{1,14}(\.\d{1,4})?$/, "Use a number with up to 4 decimals")
  .optional()
  .or(z.literal(""))
  .transform((v) => v || undefined)

const expenseSchema = z.object({
  expense_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}/, "Pick a date"),
  category: z.string().trim().min(1, "Category is required").max(100),
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,14}(\.\d{1,4})?$/, "Enter an amount"),
  // Tax is optional by design: most expenses are a single figure.
  cgst: optionalDecimal,
  sgst: optionalDecimal,
  igst: optionalDecimal,
  payment_method: z.enum(PAYMENT_METHODS).optional(),
  reference_no: optionalStr,
  supplier_id: optionalStr,
  description: optionalStr,
  notes: optionalStr,
})

function firstIssue(error: z.ZodError): ActionState {
  const issue = error.issues[0]
  return { error: issue.message, field: String(issue.path[0] ?? "") }
}

function fail(err: unknown): ActionState {
  return { error: describeError(err) }
}

function revalidate() {
  revalidatePath("/expenses")
  revalidatePath("/dashboard")
}

export async function createExpense(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return firstIssue(parsed.error)
  try {
    const token = await requireToken()
    const expense = await expenseApi.createExpense(token, parsed.data)
    revalidate()
    return { success: `Recorded ${expense.category}`, id: expense.id }
  } catch (err) {
    return fail(err)
  }
}

export async function updateExpense(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const id = String(formData.get("id") ?? "")
  if (!id) return { error: "Missing expense" }
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return firstIssue(parsed.error)
  try {
    const token = await requireToken()
    await expenseApi.updateExpense(token, id, parsed.data)
    revalidate()
    return { success: "Saved" }
  } catch (err) {
    return fail(err)
  }
}

export async function deleteExpense(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const id = String(formData.get("id") ?? "")
  if (!id) return { error: "Missing expense" }
  try {
    const token = await requireToken()
    await expenseApi.deleteExpense(token, id)
    revalidate()
    return { success: "Deleted" }
  } catch (err) {
    return fail(err)
  }
}
