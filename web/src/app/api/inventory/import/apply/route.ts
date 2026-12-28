import { revalidatePath } from "next/cache"
import { inventoryApi } from "@/lib/inventory/inventory-service"
import { forwardImport } from "@/lib/inventory/import/forward"

export const runtime = "nodejs"
export const maxDuration = 300

/** Creates and updates every product of the reviewed plan that previews clean. */
export async function POST(request: Request) {
  const response = await forwardImport(request, inventoryApi.applyImport)
  if (response.ok) revalidatePath("/inventory")
  return response
}
