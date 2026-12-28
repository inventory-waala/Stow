import "server-only"

import { getSession } from "@/lib/auth/session"
import { describeError } from "../data"
import { InventoryServiceError } from "../inventory-service"
import type { ImportRequest } from "./apply"

/**
 * Shared by the preview and apply routes. Route handlers rather than server
 * actions, because a plan for a few thousand rows is past a server action's
 * 1 MB body limit. The body was built by `toImportRequest` in the browser and
 * inventory-service validates it strictly, so it is passed through as is.
 */
export async function forwardImport<T>(
  request: Request,
  call: (token: string, body: ImportRequest) => Promise<T>
): Promise<Response> {
  const session = await getSession()
  if (!session) return Response.json({ error: "Your session has expired. Sign in again." }, { status: 401 })

  let body: ImportRequest
  try {
    body = (await request.json()) as ImportRequest
  } catch {
    return Response.json({ error: "That request was not JSON." }, { status: 400 })
  }

  try {
    return Response.json(await call(session.accessToken, body), { headers: { "Cache-Control": "no-store" } })
  } catch (err) {
    const status = err instanceof InventoryServiceError ? err.status : 502
    return Response.json({ error: describeError(err) }, { status })
  }
}
