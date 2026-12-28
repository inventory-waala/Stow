"use client"

import { ArrowLeftRightIcon } from "lucide-react"

import type { Location, Size } from "@/lib/inventory/types"
import { Button } from "@/components/ui/button"
import {
  FormSheet,
  FormSheetContent,
  FormSheetHeader,
  FormSheetTrigger,
} from "@/components/shared/form-sheet"
import { MovementForm } from "./movement-form"

/** Records a movement for one stock line of a variant, from the product page. */
export function MoveStockSheet({
  productId,
  variantName,
  size,
  locations,
}: {
  productId: string
  variantName: string
  size: Size
  locations: Location[]
}) {
  const label = size.label === "Default" ? variantName : `${variantName} · ${size.label}`

  return (
    <FormSheet>
      <FormSheetTrigger
        render={
          <Button variant="outline" size="sm" className="rounded-full">
            <ArrowLeftRightIcon className="size-3.5" />
            Move
          </Button>
        }
      />
      <FormSheetContent width="md">
        <FormSheetHeader
          title={`Move stock — ${label}`}
          subtitle={
            size.sku ? (
              <span className="font-mono">{size.sku}</span>
            ) : (
              "Receive, issue, transfer or count this line."
            )
          }
        />
        <MovementForm
          target={{ sizeId: size.id, productId, unit: size.unit, totals: size.stock_totals }}
          locations={locations}
        />
      </FormSheetContent>
    </FormSheet>
  )
}
