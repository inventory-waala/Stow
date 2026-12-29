"use client"

import { markStaleOnNewRender, preload, useRefreshAfterMarkStale } from "@/lib/data/use-resource"
import type { ResourceName } from "@/lib/data/resources"
import type { ResourceParams } from "@/lib/data/loaded"

export type Preload = [ResourceName, ResourceParams?][]

/**
 * Renders nothing. Placed first on a page, so it runs before the page's
 * sections render:
 *  - a new `stamp` means the server rendered the page again, so cached data
 *    is marked stale (see markStaleOnNewRender)
 *  - `preload` starts every request the page needs at once
 */
export function PageDataClient({ stamp, preload: wanted = [] }: { stamp: string; preload?: Preload }) {
  markStaleOnNewRender(stamp)
  for (const [resource, params] of wanted) preload(resource, params)
  useRefreshAfterMarkStale(stamp)
  return null
}
