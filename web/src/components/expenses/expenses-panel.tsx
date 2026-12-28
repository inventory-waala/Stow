"use client"

import { useActionState, useMemo, useState } from "react"
import { PlusIcon } from "lucide-react"

import { createExpense, type ActionState } from "@/lib/expenses/actions"
import {
  PAYMENT_METHODS,
  SUGGESTED_CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type PaymentMethod,
} from "@/lib/expenses/types"
import type { Supplier } from "@/lib/purchases/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  FormSheet,
  FormSheetBody,
  FormSheetContent,
  FormSheetDescription,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetTrigger,
} from "@/components/shared/form-sheet"
import { Textarea } from "@/components/ui/textarea"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Card, CardList, CardTop, MetaLine, TableWrap } from "@/components/shared/mobile"
import { EmptyRow, FormAlert, fmtMoney } from "@/components/inventory/primitives"
import { SelectField } from "@/components/inventory/select-field"
import { formatDateMedium } from "@/lib/format/date"

const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK: "Bank transfer",
  UPI: "UPI",
  CARD: "Card",
  CHEQUE: "Cheque",
  OTHER: "Other",
}

const METHOD_OPTIONS = PAYMENT_METHODS.map((m) => ({
  value: m,
  label: METHOD_LABELS[m],
}))


/** True when any tax was entered, which is the uncommon case. */
const hasTax = (e: Expense) =>
  Number(e.cgst) > 0 || Number(e.sgst) > 0 || Number(e.igst) > 0

export function NewExpenseSheet({
  suppliers,
  categories,
}: {
  suppliers: Supplier[]
  categories: ExpenseCategory[]
}) {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(0)
  const [showTax, setShowTax] = useState(false)
  const [state, action, pending] = useActionState(createExpense, undefined)

  // Cost heads this tenant already uses come first, then the defaults it has
  // not used yet, so the list reflects their books rather than our guesses.
  const categoryOptions = useMemo(() => {
    const used = categories.map((c) => c.category)
    const seen = new Set(used.map((c) => c.toLowerCase()))
    return [...used, ...SUGGESTED_CATEGORIES.filter((c) => !seen.has(c.toLowerCase()))]
  }, [categories])

  const supplierOptions = useMemo(
    () => [
      { value: "", label: "No payee" },
      ...suppliers.map((s) => ({ value: s.id, label: s.name })),
    ],
    [suppliers]
  )

  return (
    <FormSheet
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setSession((n) => n + 1)
          setShowTax(false)
        }
        setOpen(o)
      }}
    >
      <FormSheetTrigger
        render={
          <Button className="rounded-full px-4">
            <PlusIcon className="size-4" />
            New expense
          </Button>
        }
      />
      <FormSheetContent width="lg">
        <FormSheetHeader title="New expense" />

        <form key={session} action={action} className="contents">
          <FormSheetBody>
            <FormSheetDescription>
              A cost that never enters stock — rent, salaries, freight. Date,
              category and amount are all that is required.
            </FormSheetDescription>

            <FormAlert state={state} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="expense_date">Date</Label>
                <Input
                  id="expense_date"
                  name="expense_date"
                  type="date"
                  required
                  defaultValue={new Date().toISOString().slice(0, 10)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="amount">Amount</Label>
                <Input
                  id="amount"
                  name="amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              {/* Free text with suggestions: the server accepts any cost head, so
                  a new one must not need a code change. */}
              <Input
                id="category"
                name="category"
                list="expense-categories"
                placeholder="Rent, Salaries, Freight…"
                required
              />
              <datalist id="expense-categories">
                {categoryOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="payment_method">Paid by</Label>
                <SelectField
                  id="payment_method"
                  name="payment_method"
                  options={METHOD_OPTIONS}
                  defaultValue="CASH"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reference_no">Reference</Label>
                <Input
                  id="reference_no"
                  name="reference_no"
                  placeholder="Cheque or UPI ref"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="supplier_id">Payee</Label>
              <SelectField
                id="supplier_id"
                name="supplier_id"
                options={supplierOptions}
                defaultValue=""
                placeholder="No payee"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                name="description"
                placeholder="What it was for"
              />
            </div>

            {/* Tax is hidden until asked for: most expenses are a single figure,
                and three empty GST boxes on every entry would slow that down. */}
            {showTax ? (
              <fieldset className="space-y-3 rounded-2xl border border-dashed border-border p-4">
                <legend className="px-1 text-sm font-medium">Tax</legend>
                <p className="text-xs text-muted-foreground">
                  Leave blank where it does not apply. The total is the amount
                  plus whatever is entered here.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(["cgst", "sgst", "igst"] as const).map((f) => (
                    <div key={f} className="space-y-1.5">
                      <Label htmlFor={f}>{f.toUpperCase()}</Label>
                      <Input id={f} name={f} inputMode="decimal" placeholder="0.00" />
                    </div>
                  ))}
                </div>
              </fieldset>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => setShowTax(true)}
              >
                Add tax
              </Button>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" name="notes" rows={2} />
            </div>

          </FormSheetBody>

          <FormSheetFooter>
            <Button type="submit" disabled={pending} className="rounded-full">
              {pending ? "Saving…" : "Record expense"}
            </Button>
          </FormSheetFooter>
        </form>
      </FormSheetContent>
    </FormSheet>
  )
}

export function ExpensesTable({ items }: { items: Expense[] }) {
  if (!items.length) {
    return (
      <EmptyRow>
        No expenses recorded yet. Add one to start tracking what the business
        spends outside stock.
      </EmptyRow>
    )
  }
  return (
    <>
      <CardList>
        {items.map((e) => (
          <Card key={e.id}>
            <CardTop>
              <div className="min-w-0">
                <p className="font-medium">{e.category}</p>
                {e.description ? (
                  <p className="text-xs text-muted-foreground">{e.description}</p>
                ) : null}
              </div>
              <div className="shrink-0 text-right">
                <p className="font-mono font-medium tabular">
                  {fmtMoney(e.total_amount, e.currency)}
                </p>
                {hasTax(e) ? (
                  <p className="text-xs text-muted-foreground">
                    incl. tax on {fmtMoney(e.amount, e.currency)}
                  </p>
                ) : null}
              </div>
            </CardTop>

            <MetaLine
              items={[
                <span key="d" className="tabular">{formatDateMedium(e.expense_date)}</span>,
                METHOD_LABELS[e.payment_method],
                e.supplier?.name ?? null,
                e.reference_no ? (
                  <span key="r" className="font-mono">{e.reference_no}</span>
                ) : null,
              ]}
            />
          </Card>
        ))}
      </CardList>

      <TableWrap>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Date</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Payee</TableHead>
            <TableHead>Paid by</TableHead>
            <TableHead className="pr-5 text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((e) => (
            <TableRow key={e.id}>
              <TableCell className="pl-5 whitespace-nowrap tabular">
                {formatDateMedium(e.expense_date)}
              </TableCell>
              <TableCell>
                <span className="block font-medium">{e.category}</span>
                {e.description ? (
                  <span className="block text-xs text-muted-foreground">
                    {e.description}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {e.supplier?.name ?? "—"}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {METHOD_LABELS[e.payment_method]}
                {e.reference_no ? (
                  <span className="block font-mono text-xs">{e.reference_no}</span>
                ) : null}
              </TableCell>
              <TableCell className="pr-5 text-right font-mono tabular">
                <span className="block">{fmtMoney(e.total_amount, e.currency)}</span>
                {hasTax(e) ? (
                  <span className="block text-xs text-muted-foreground">
                    incl. tax on {fmtMoney(e.amount, e.currency)}
                  </span>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </TableWrap>
    </>
  )
}
