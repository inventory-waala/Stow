"use client"

import { useActionState, useState } from "react"
import { PlusIcon } from "lucide-react"

import { createSupplier, type ActionState } from "@/lib/purchases/actions"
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { formatDateMedium } from "@/lib/format/date"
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

/** `type`/`inputMode` pick the phone keyboard each field is filled with. */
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
  { name: "cin", label: "CIN", autoCapitalize: "characters" },
  { name: "state", label: "State", autoCapitalize: "words" },
  { name: "division", label: "Division", autoCapitalize: "words" },
]

export function NewSupplierSheet() {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(0)
  const [state, action, pending] = useActionState(createSupplier, undefined)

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
            New supplier
          </Button>
        }
      />
      <FormSheetContent width="lg">
        <FormSheetHeader title="New supplier" />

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
              {pending ? "Saving…" : "Add supplier"}
            </Button>
          </FormSheetFooter>
        </form>
      </FormSheetContent>
    </FormSheet>
  )
}


function DetailRow({
  label,
  value,
  mono = false,
  stacked = false,
}: {
  label: string
  value: string | number | null | undefined
  mono?: boolean
  /** Label above the value, for text too long to sit opposite it. */
  stacked?: boolean
}) {
  const shown =
    value === null || value === undefined || String(value).trim() === ""
      ? null
      : String(value)
  const empty = shown === null
  return (
    <div
      className={
        stacked ? "space-y-0.5" : "flex items-baseline justify-between gap-4"
      }
    >
      <dt className={cn("text-muted-foreground", !stacked && "shrink-0")}>
        {label}
      </dt>
      <dd
        className={cn(
          !stacked && "text-right",
          mono && "font-mono text-xs",
          empty && "text-muted-foreground"
        )}
      >
        {shown ?? "—"}
      </dd>
    </div>
  )
}

function DetailGroup({
  title,
  children,
  plain = false,
}: {
  title: string
  children: React.ReactNode
  /**
   * Render the body as a div rather than a dl. A <dl> may only contain
   * dt/dd/div, and invalid nesting is one of the things React reports as a
   * hydration mismatch — so free prose gets a plain container.
   */
  plain?: boolean
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {title}
      </p>
      {plain ? (
        <div className="space-y-2 text-sm">{children}</div>
      ) : (
        <dl className="space-y-2 text-sm">{children}</dl>
      )}
    </div>
  )
}

/**
 * Every field on the supplier, blanks included — the table shows five of
 * fourteen, and which details are *missing* is as useful as which are filled
 * in when you are chasing a GSTIN before raising a purchase order.
 */
export function SupplierDetailsDialog({
  supplier,
  onClose,
}: {
  supplier: Supplier | null
  onClose: () => void
}) {
  return (
    <Dialog open={supplier !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        {supplier ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 pr-8">
                {supplier.name}
                <StatusBadge status={supplier.status} />
              </DialogTitle>
              <DialogDescription>
                {supplier.code ? (
                  <span className="font-mono">{supplier.code}</span>
                ) : (
                  "No internal code"
                )}
                {" · added "}
                {formatDateMedium(supplier.created_at)}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-5">
              <DetailGroup title="Contact">
                <DetailRow label="Phone" value={supplier.phone} />
                <DetailRow label="Email" value={supplier.email} />
                <DetailRow label="Address" value={supplier.address} stacked />
              </DetailGroup>

              <DetailGroup title="Registration">
                <DetailRow label="GSTIN" value={supplier.gstin} mono />
                <DetailRow label="PAN" value={supplier.pan} mono />
                <DetailRow label="CIN" value={supplier.cin} mono />
              </DetailGroup>

              <DetailGroup title="Location">
                <DetailRow label="State" value={supplier.state} />
                <DetailRow label="Division" value={supplier.division} />
              </DetailGroup>

              <DetailGroup title="Activity">
                <DetailRow
                  label="Purchase orders"
                  value={supplier._count?.purchases ?? 0}
                />
              </DetailGroup>

              {supplier.notes?.trim() ? (
                <DetailGroup title="Notes" plain>
                  <p className="text-sm whitespace-pre-wrap">{supplier.notes}</p>
                </DetailGroup>
              ) : null}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export function SuppliersTable({ items }: { items: Supplier[] }) {
  const [selected, setSelected] = useState<Supplier | null>(null)

  if (!items.length) {
    return <EmptyRow>No suppliers yet. Add one to raise a purchase order.</EmptyRow>
  }
  return (
    <>
      <CardList>
        {items.map((s) => (
          <Card
            key={s.id}
            onClick={() => setSelected(s)}
            className="cursor-pointer"
          >
            <CardTop>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => setSelected(s)}
                  className="block text-left font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {s.name}
                </button>
                {s.code ? (
                  <p className="font-mono text-xs text-muted-foreground">{s.code}</p>
                ) : null}
              </div>
              <div className="shrink-0">
                <StatusBadge status={s.status} />
              </div>
            </CardTop>

            <MetaLine
              items={[
                s.phone ?? s.email ?? null,
                s.gstin ? <span key="g" className="font-mono">{s.gstin}</span> : null,
                `${s._count?.purchases ?? 0} ${(s._count?.purchases ?? 0) === 1 ? "order" : "orders"}`,
              ]}
            />
          </Card>
        ))}
      </CardList>

      <TableWrap>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Supplier</TableHead>
              <TableHead>GSTIN</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead className="text-right">Orders</TableHead>
              <TableHead className="pr-5 text-right">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((s) => (
              // Clicking anywhere on the row opens the details. The name is
              // also a button so the same thing is reachable by keyboard —
              // putting the handler on the <tr> alone would leave it
              // mouse-only, and giving the row button semantics would break
              // the table for screen readers.
              <TableRow
                key={s.id}
                onClick={() => setSelected(s)}
                className="cursor-pointer"
              >
                <TableCell className="pl-5">
                  <button
                    type="button"
                    onClick={() => setSelected(s)}
                    className="block text-left font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {s.name}
                  </button>
                  {s.code ? (
                    <span className="block font-mono text-xs text-muted-foreground">
                      {s.code}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="font-mono text-xs">{s.gstin ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {s.phone ?? s.email ?? "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular">
                  {s._count?.purchases ?? 0}
                </TableCell>
                <TableCell className="pr-5 text-right">
                  <StatusBadge status={s.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableWrap>

      <SupplierDetailsDialog
        supplier={selected}
        onClose={() => setSelected(null)}
      />
    </>
  )
}
