"use client"

import { use, useEffect, useSyncExternalStore } from "react"

import type { ResourceData, ResourceName } from "./resources"
import type { Loaded, ResourceParams } from "./loaded"

/**
 * Browser-side data for app pages.
 *
 * Each read goes to /api/data/<resource>, which forwards it to the right
 * service with the session token (see lib/data/resources.ts). Results are
 * kept in memory for the life of the tab, so going back to a page shows what
 * it showed last time straight away and refreshes it underneath.
 *
 * Freshness: every server render of a page bumps a generation number (see
 * <PageData> and markStaleOnNewRender). A server render happens on each navigation and after every
 * server action that calls revalidatePath, so after a save the next render
 * marks everything stale and mounted sections fetch again, keeping what they
 * had on screen until the new answer arrives.
 */

/**
 * One per URL, for the life of the tab. A refetch updates it in place rather
 * than replacing it, because of what use() requires: a render that suspends on
 * a promise has to go on calling use() on that same promise, including the
 * render right after it resolves. So `first` is fixed and every read use()s
 * it; swapping in another promise, or reading a value instead, would drop the
 * use() call on exactly that render, which React reports as a conditional
 * use().
 */
type Entry = {
  /**
   * The first request for this URL. Always use()d, so the first read of it
   * suspends and every later read gets its answer back synchronously.
   */
  readonly first: Promise<Loaded<unknown>>
  /** The newest answer, once a refetch has returned one. */
  latest?: Loaded<unknown>
  /** The refetch in flight, so a slow answer cannot overwrite a newer one. */
  pending?: Promise<Loaded<unknown>>
  /** The generation this entry last fetched for; see markStaleOnNewRender. */
  generation: number
}

const cache = new Map<string, Entry>()
let generation = 0

let version = 0
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const getVersion = () => version
function notify() {
  version++
  for (const listener of listeners) listener()
}

export function resourceUrl(resource: ResourceName, params: ResourceParams = {}) {
  const search = new URLSearchParams()
  for (const key of Object.keys(params).sort()) {
    const value = params[key]
    if (value !== undefined && value !== "") search.set(key, String(value))
  }
  const qs = search.toString()
  return `/api/data/${resource}${qs ? `?${qs}` : ""}`
}

/** Never settles: the page is about to be replaced by /login. */
const never = new Promise<never>(() => {})

async function request(url: string): Promise<Loaded<unknown>> {
  let res: Response
  try {
    res = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } })
  } catch {
    return { ok: false, error: "Couldn't reach Stow. Check your connection and try again." }
  }
  // proxy.ts answers a signed-out request with a redirect to /login, which
  // fetch follows; the route itself answers 401 if the token was rejected.
  if (res.status === 401 || res.redirected) {
    const next = `${window.location.pathname}${window.location.search}`
    // A full load on purpose: it drops this tab's cached data with the session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${encodeURIComponent(next)}`)
    return never
  }
  try {
    return (await res.json()) as Loaded<unknown>
  } catch {
    return { ok: false, error: res.statusText || "Something went wrong" }
  }
}

function load(url: string): Entry {
  const current = cache.get(url)
  if (current) {
    if (current.generation === generation) return current

    // Stale: ask again, and keep the answer it has on screen until the new one
    // lands. The entry itself stays, so a read that suspended on `first` goes
    // on reading `first`.
    current.generation = generation
    const refetch = request(url)
    current.pending = refetch
    refetch.then((value) => {
      // A newer request for the same URL may have started since.
      if (current.pending !== refetch) return
      current.pending = undefined
      current.latest = value
      notify()
    })
    return current
  }

  const entry: Entry = { first: request(url), generation }
  entry.first.then(() => {
    // React retries whatever suspended on `first` by itself; this is for
    // anything that mounted meanwhile and is showing an older answer.
    if (cache.get(url) === entry) notify()
  })
  cache.set(url, entry)
  return entry
}

/**
 * Starts requests without waiting for them, so the sections of a page fetch
 * in parallel instead of one after another as each suspends. Safe to call
 * during render; does nothing on the server.
 */
export function preload(resource: ResourceName, params?: ResourceParams) {
  if (typeof window === "undefined") return
  load(resourceUrl(resource, params))
}

let lastStamp: string | undefined

/**
 * Called while rendering <PageData>, before the page's sections render, with
 * a value that is new on every server render of the page. A new value means
 * the server rendered the page again (a navigation, or a server action that
 * revalidated it), so everything cached is marked stale and the sections
 * rendered right after pick that up in the same pass. Repeating it (strict
 * mode, a discarded render) costs one extra refetch at most.
 */
export function markStaleOnNewRender(stamp: string) {
  if (stamp === lastStamp) return
  if (lastStamp !== undefined) generation++
  lastStamp = stamp
}

/** Lets subscribed sections re-render after markStaleOnNewRender(). */
export function useRefreshAfterMarkStale(key: unknown) {
  useEffect(() => {
    notify()
  }, [key])
}

/**
 * Reads a resource, suspending until its first answer arrives. Render it
 * under the page's <PageBoundary>, which shows the one loader meanwhile.
 */
export function useResource<K extends ResourceName>(
  resource: K,
  params?: ResourceParams
): Loaded<ResourceData[K]> {
  useSyncExternalStore(subscribe, getVersion, getVersion)
  const entry = load(resourceUrl(resource, params))
  // use() unconditionally, on a promise that never changes: that is what keeps
  // it legal across renders. It suspends on the first read and returns the
  // first answer after that; a refetch shows up as `latest`. See Entry.
  const first = use(entry.first)
  return (entry.latest ?? first) as Loaded<ResourceData[K]>
}

/** useResource that only fetches when `enabled`; null otherwise. */
export function useResourceIf<K extends ResourceName>(
  enabled: boolean,
  resource: K,
  params?: ResourceParams
): Loaded<ResourceData[K]> | null {
  useSyncExternalStore(subscribe, getVersion, getVersion)
  if (!enabled) return null
  const entry = load(resourceUrl(resource, params))
  // Same as useResource; see Entry.
  const first = use(entry.first)
  return (entry.latest ?? first) as Loaded<ResourceData[K]>
}
