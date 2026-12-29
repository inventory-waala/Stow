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
type Entry = {
  promise: Promise<Loaded<unknown>>
  /** Last answer, kept while a newer request is in flight. */
  value?: Loaded<unknown>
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
  if (current && current.generation === generation) return current

  const entry: Entry = {
    value: current?.value,
    generation,
    promise: request(url),
  }
  entry.promise.then((value) => {
    entry.value = value
    // A newer request for the same URL may have replaced this one already.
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
  return (entry.value ?? use(entry.promise)) as Loaded<ResourceData[K]>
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
  return (entry.value ?? use(entry.promise)) as Loaded<ResourceData[K]>
}
