import { NextResponse, type NextRequest } from "next/server"

import { getSession } from "@/lib/auth/session"
import { isResourceName, resources } from "@/lib/data/resources"

/**
 * Read endpoint behind useResource(). Pages load their data in the browser
 * through here, so a click shows the page at once and each section fills in
 * as its own request returns.
 *
 * Answers with the same `Loaded` shape the server loaders return. 401 means
 * the session is gone; the hook sends the user to /login on it.
 */
const headers = { "Cache-Control": "private, no-store" }

export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/data/[resource]">
) {
  const { resource } = await params
  if (!isResourceName(resource)) {
    return NextResponse.json(
      { ok: false, error: "Unknown resource" },
      { status: 404, headers }
    )
  }

  // proxy.ts has already refreshed an expired token by now, so no session
  // here means the user is genuinely signed out.
  if (!(await getSession())) {
    return NextResponse.json(
      { ok: false, error: "You are signed out." },
      { status: 401, headers }
    )
  }

  try {
    const result = await resources[resource](request.nextUrl.searchParams)
    return NextResponse.json(result, { headers })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Something went wrong" },
      { status: 500, headers }
    )
  }
}
