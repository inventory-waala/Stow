"use client"

import { useActionState, useState } from "react"
import { PlusIcon } from "lucide-react"

import { createCustomer } from "@/lib/orders/actions"
import type { Customer } from "@/lib/orders/types"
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
import { EmptyRow, FormAlert } from "@/components/inventory/primitives"
import { StatusBadge } from "@/components/commerce/status-badge"

/**
 * `type` and `inputMode` are here for the phone: they pick the keyboard the
 * field is filled with. A phone number on an alphabetic keyboard, or a GSTIN
 * that the keyboard keeps sentence-casing, is a field typed twice.
 */
const FIELDS: Array<{
  name: string
  label: string
  placeholder?: string
  type?: React.HTMLInputTypeAttribute
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"]
  autoCapitalize?: string
}> = [
  { name: "code", label: "Code", placeholder: "Internal reference", autoCapitalize: "characters" },
  { name: "phone", label: "Phone", type: "tel", inputMode: "tel" },
  { name: "email", label: "Email", type: "email", inputMode: "email", autoCapitalize: "none" },
  { name: "gstin", label: "GSTIN", placeholder: "22AAAAA0000A1Z5", autoCapitalize: "characters" },
  { name: "pan", label: "PAN", placeholder: "AAAAA0000A", autoCapitalize: "characters" },
  { name: "state", label: "State", autoCapitalize: "words" },
]

export function NewCustomerSheet() {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(0)
  const [state, action, pending] = useActionState(createCustomer, undefined)

  return (
    <FormSheet
      open={open}
      onOpenChange={(o) => {
        if (o) setSession((n) => n + 1)
        setOpen(o)
      }}
    >
      <FormSheetTrigger
        render={
          <Button className="rounded-full px-4">
            <PlusIcon className="size-4" />
            New customer
          </Button>
        }
      />
      <FormSheetContent width="lg">
        <FormSheetHeader title="New customer" />

        <form key={session} action={action} className="contents">
          <FormSheetBody>
            <FormSheetDescription>
              Only a name is required. GSTIN and PAN are checked for shape, not
              against any registry.
            </FormSheetDescription>

            <FormAlert state={state} />

            <div className="space-y-1.5">
              <Label htmlFor="name">Name</Label>
              <Input id="name" name="name" required />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <div key={f.name} className="space-y-1.5">
                  <Label htmlFor={f.name}>{f.label}</Label>
                  <Input
                    id={f.name}
                    name={f.name}
                    placeholder={f.placeholder}
                    type={f.type}
                    inputMode={f.inputMode}
                    autoCapitalize={f.autoCapitalize}
                  />
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="address">Address</Label>
              <Textarea id="address" name="address" rows={2} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" name="notes" rows={2} />
            </div>
          </FormSheetBody>

          <FormSheetFooter>
            <Button type="submit" disabled={pending} className="rounded-full">
              {pending ? "Saving…" : "Add customer"}
            </Button>
          </FormSheetFooter>
        </form>
      </FormSheetContent>
    </FormSheet>
  )
}

export function CustomersTable({ items }: { items: Customer[] }) {
  if (!items.length) {
    return <EmptyRow>No customers yet. Add one to raise an order.</EmptyRow>
  }
  return (
    <>
      <CardList>
        {items.map((c) => (
          <Card key={c.id}>
            <CardTop>
              <div className="min-w-0">
                <p className="font-medium">{c.name}</p>
                {c.code ? (
                  <p className="font-mono text-xs text-muted-foreground">{c.code}</p>
                ) : null}
              </div>
              <div className="shrink-0">
                <StatusBadge status={c.status} />
              </div>
            </CardTop>

            <MetaLine
              items={[
                c.phone ?? c.email ?? null,
                c.gstin ? <span key="g" className="font-mono">{c.gstin}</span> : null,
                `${c._count?.orders ?? 0} ${(c._count?.orders ?? 0) === 1 ? "order" : "orders"}`,
              ]}
            />
          </Card>
        ))}
      </CardList>

      <TableWrap>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Customer</TableHead>
            <TableHead>GSTIN</TableHead>
            <TableHead>Contact</TableHead>
            <TableHead className="text-right">Orders</TableHead>
            <TableHead className="pr-5 text-right">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="pl-5">
                <span className="block font-medium">{c.name}</span>
                {c.code ? (
                  <span className="block font-mono text-xs text-muted-foreground">
                    {c.code}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="font-mono text-xs">{c.gstin ?? "—"}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {c.phone ?? c.email ?? "—"}
              </TableCell>
              <TableCell className="text-right font-mono tabular">
                {c._count?.orders ?? 0}
              </TableCell>
              <TableCell className="pr-5 text-right">
                <StatusBadge status={c.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </TableWrap>
    </>
  )
}
