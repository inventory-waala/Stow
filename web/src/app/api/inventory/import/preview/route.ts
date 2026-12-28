import { inventoryApi } from "@/lib/inventory/inventory-service"
import { forwardImport } from "@/lib/inventory/import/forward"

export const runtime = "nodejs"

/** What the reviewed plan would create and update; writes nothing. */
export async function POST(request: Request) {
  return forwardImport(request, inventoryApi.previewImport)
}
