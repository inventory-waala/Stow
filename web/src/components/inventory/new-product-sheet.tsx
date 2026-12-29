"use client"

import { useActionState, useEffect, useState, useTransition } from "react"
import Link from "next/link"
import { CheckCircle2Icon, PlusIcon } from "lucide-react"

import { createProductAction, type ActionState } from "@/lib/inventory/actions"
import type { Location, VariantType } from "@/lib/inventory/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  FormSheet,
  FormSheetBody,
  FormSheetContent,
  FormSheetDescription,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetTrigger,
} from "@/components/shared/form-sheet"
import { FormAlert } from "./primitives"
import { BarcodeInput } from "./scanner/barcode-input"
import { SchemaFields } from "./schema-fields"
import { SelectField } from "./select-field"
import { VariantForm } from "./variant-form"

/** The last product created in this sheet session, shown above a fresh form. */
function CreatedNotice({ state, onDismiss }: { state: ActionState; onDismiss: () => void }) {
  if (!state?.success || !state.id) return null
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/30 bg-brand-soft p-3 text-sm text-brand">
      <span className="inline-flex items-center gap-2">
        <CheckCircle2Icon className="size-4" />
        {state.success} Add another below, or
        <Link href={`/inventory/${state.id}`} className="font-medium underline underline-offset-4">
          open it
        </Link>
        .
      </span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-xs underline-offset-4 hover:underline">
        Dismiss
      </button>
    </div>
  )
}

/**
 * The sheet stays open after a product is created so several can be added in
 * a row: the form remounts empty (new `session`) and the success is shown
 * above it with a link to the product.
 */
export function NewProductSheet({ variantTypes, locations = [] }: { variantTypes: VariantType[]; locations?: Location[] }) {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(0)
  const [created, setCreated] = useState<ActionState>(undefined)

  return (
    <FormSheet
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setSession((n) => n + 1)
          setCreated(undefined)
        }
        setOpen(o)
      }}
    >
      <FormSheetTrigger
        render={
          <Button className="rounded-full px-4">
            <PlusIcon className="size-4" strokeWidth={2} />
            New product
          </Button>
        }
      />
      <NewProductForm
        key={session}
        variantTypes={variantTypes}
        locations={locations}
        created={created}
        onCreated={(state) => {
          setCreated(state)
          setSession((n) => n + 1)
        }}
        onDismiss={() => setCreated(undefined)}
      />
    </FormSheet>
  )
}

/** The one stock line of a product that has no sizes or colours. */
function SimpleUnitFields({ disabled }: { disabled?: boolean }) {
  // Posted as one untyped variant with a single "Default" size, the same
  // shape the server builds for a single unit.
  const p = "variants[0]"
  return (
    <div className="grid gap-4">
      <input type="hidden" name={`${p}[name]`} value="Default" />
      <input type="hidden" name={`${p}[sizes][0][label]`} value="Default" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor="np-sell">Selling price</Label>
          <Input id="np-sell" name={`${p}[sizes][0][sell_price]`} inputMode="decimal" placeholder="0.00" disabled={disabled} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="np-cost">Cost price</Label>
          <Input id="np-cost" name={`${p}[sizes][0][cost_price]`} inputMode="decimal" placeholder="Optional" disabled={disabled} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="np-stock">In stock now</Label>
          <Input id="np-stock" name={`${p}[sizes][0][opening_stock]`} inputMode="decimal" placeholder="0" disabled={disabled} />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="np-sku">SKU</Label>
        <Input id="np-sku" name={`${p}[sizes][0][sku]`} maxLength={128} placeholder="Optional" disabled={disabled} />
      </div>
    </div>
  )
}

function NewProductForm({
  variantTypes,
  locations,
  created,
  onCreated,
  onDismiss,
}: {
  variantTypes: VariantType[]
  locations: Location[]
  created: ActionState
  onCreated: (state: ActionState) => void
  onDismiss: () => void
}) {
  const [state, action, pending] = useActionState(createProductAction, undefined)
  const [, startTransition] = useTransition()
  // Most products are a single item; sizes and colours are opt-in.
  const [hasOptions, setHasOptions] = useState(false)
  const [rows, setRows] = useState<number[]>([0])
  const [nextRow, setNextRow] = useState(1)
  const defaultLocation = locations.find((l) => l.is_default) ?? locations[0]

  // A successful create hands the result to the sheet, which remounts this form empty.
  useEffect(() => {
    if (state?.success && state.id) onCreated(state)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  return (
    <FormSheetContent width="2xl">
      <FormSheetHeader title="New product" />
      <form
        // Submitting through onSubmit, not the form's action, keeps what was
        // typed on screen when the server sends back an error; React clears a
        // form after its action runs.
        onSubmit={(e) => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          startTransition(() => action(fd))
        }}
        className="contents"
      >
        <FormSheetBody className="grid content-start gap-5 space-y-0">
          <FormSheetDescription>
            Name it, price it and say how many you have. Turn on sizes or
            colours if it comes in more than one.
          </FormSheetDescription>
          <CreatedNotice state={created} onDismiss={onDismiss} />
          <FormAlert state={state?.error ? state : undefined} />

          <div className="grid gap-2">
            <Label htmlFor="np-name">Name</Label>
            <Input id="np-name" name="name" required maxLength={200} disabled={pending} placeholder="Product name" />
          </div>

          {/* On the product, not on a size: the label on the box is the same
              one whatever colour or size is inside. */}
          <div className="grid gap-2">
            <Label htmlFor="np-barcode">Barcode</Label>
            <BarcodeInput id="np-barcode" name="barcode" placeholder="Scan or type" disabled={pending} />
            <p className="text-xs text-muted-foreground">
              The code printed on this article. Scanning it later finds the product, whichever size you are counting.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2">
            <Label htmlFor="np-options" className="text-sm font-normal">
              Comes in sizes, colours or other options
            </Label>
            <Switch id="np-options" checked={hasOptions} onCheckedChange={setHasOptions} disabled={pending} />
          </div>

          {hasOptions ? (
            <div className="grid gap-3">
              <div className="flex items-center justify-between">
                <Label>Variants</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-full"
                  disabled={pending}
                  onClick={() => {
                    setRows((r) => [...r, nextRow])
                    setNextRow((n) => n + 1)
                  }}
                >
                  <PlusIcon className="size-3.5" />
                  Add variant
                </Button>
              </div>
              <p className="-mt-2 text-xs text-muted-foreground">
                A variant is a named version, like a colour, a style or a pack. Its variant type decides what it records and which field splits its stock.
              </p>
              {rows.map((id, i) => (
                <VariantForm
                  key={id}
                  prefix={`variants[${id}]`}
                  variantTypes={variantTypes}
                  disabled={pending}
                  title={`Variant ${i + 1}`}
                  withStock
                  onRemove={rows.length > 1 ? () => setRows((r) => r.filter((x) => x !== id)) : undefined}
                />
              ))}
            </div>
          ) : (
            <SimpleUnitFields disabled={pending} />
          )}

          {locations.length > 1 ? (
            <div className="grid gap-2">
              <Label htmlFor="np-location">Stock is at</Label>
              <SelectField
                id="np-location"
                name="location_id"
                defaultValue={defaultLocation?.id}
                disabled={pending}
                options={locations.map((l) => ({ value: l.id, label: l.name }))}
              />
            </div>
          ) : null}

          <details className="group rounded-lg border border-border/70 px-3 py-2">
            <summary className="cursor-pointer text-sm text-muted-foreground">More details: code, tags, description, properties</summary>
            <div className="grid gap-4 pt-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="np-code">Code</Label>
                  <Input id="np-code" name="code" maxLength={128} disabled={pending} placeholder="Optional, e.g. PRD-001" />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="np-tags">Tags</Label>
                  <Input id="np-tags" name="tags" disabled={pending} placeholder="Comma separated, e.g. bestseller, seasonal" />
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="np-description">Description</Label>
                <Textarea id="np-description" name="description" maxLength={4000} rows={3} disabled={pending} placeholder="Optional" />
              </div>
              <div className="grid gap-2">
                <Label>Properties</Label>
                <SchemaFields
                  name="attr"
                  schema={undefined}
                  disabled={pending}
                  emptyHint="Anything this product should carry, like brand, HSN code or material. Optional."
                />
              </div>
            </div>
          </details>
        </FormSheetBody>

        <FormSheetFooter>
          <Button type="submit" disabled={pending} className="rounded-full">
            {pending ? "Creating..." : "Create product"}
          </Button>
        </FormSheetFooter>
      </form>
    </FormSheetContent>
  )
}
