"use client"

import { useActionState, useState } from "react"
import { ScanBarcodeIcon, XIcon } from "lucide-react"

import { addBarcodeAction, deleteBarcodeAction } from "@/lib/inventory/actions"
import type { Barcode } from "@/lib/inventory/types"
import { Button } from "@/components/ui/button"
import { BarcodeInput } from "./scanner/barcode-input"

/**
 * The codes printed on one article.
 *
 * A barcode names the product, not a stock line: the same label goes on the
 * box whatever colour or size is inside, which is how these tenants print
 * them. So the codes live here, on the product, and scanning one lands on the
 * article — the size is picked after.
 *
 * Several are allowed (a manufacturer EAN, an internal code, a shelf QR); the
 * first is the primary, the one a fresh label carries.
 */
export function ProductBarcodes({ productId, barcodes }: { productId: string; barcodes: Barcode[] }) {
  const [adding, setAdding] = useState(false)
  const [state, add, pending] = useActionState(addBarcodeAction.bind(null, productId), undefined)

  return (
    <div className="space-y-3">
      {barcodes.length ? (
        <ul className="flex flex-wrap gap-2">
          {barcodes.map((barcode) => (
            <BarcodeChip key={barcode.id} productId={productId} barcode={barcode} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No barcode on this article yet. Scan the one on the box and every scan of it will land here.
        </p>
      )}

      {adding ? (
        <form action={add} className="space-y-1">
          <div className="flex items-center gap-2">
            <BarcodeInput
              name="value"
              autoFocus
              required
              disabled={pending}
              aria-label="Barcode for this product"
              placeholder="Scan or type"
              inputClassName="h-8"
              submitOnScan
            />
            <Button type="submit" size="sm" variant="outline" disabled={pending} className="shrink-0 rounded-full">
              {pending ? "…" : "Save"}
            </Button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              aria-label="Cancel"
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-4" />
            </button>
          </div>
          {state?.error ? <p className="text-xs text-destructive">{state.error}</p> : null}
        </form>
      ) : (
        <Button variant="outline" size="sm" className="rounded-full" onClick={() => setAdding(true)}>
          <ScanBarcodeIcon className="size-4" />
          {barcodes.length ? "Add another code" : "Assign a barcode"}
        </Button>
      )}
    </div>
  )
}

function BarcodeChip({ productId, barcode }: { productId: string; barcode: Barcode }) {
  const [, remove, removing] = useActionState(async () => deleteBarcodeAction(productId, barcode.id), undefined)

  return (
    <li>
      <form action={remove} className="flex items-center gap-1.5 rounded-full border border-border/70 bg-card py-1 pr-1 pl-2.5">
        <span className="font-mono text-xs">{barcode.value}</span>
        {barcode.is_primary ? (
          <span className="rounded-full bg-brand-soft px-1.5 text-[10px] text-brand">primary</span>
        ) : null}
        <button
          type="submit"
          disabled={removing}
          aria-label={`Remove barcode ${barcode.value}`}
          title="Remove barcode"
          className="rounded-full p-0.5 text-muted-foreground hover:text-destructive"
          onClick={(e) => {
            if (!confirm(`Remove barcode ${barcode.value}?`)) e.preventDefault()
          }}
        >
          <XIcon className="size-3.5" />
        </button>
      </form>
    </li>
  )
}
