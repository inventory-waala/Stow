/*
 * Stow service worker. Kept deliberately small and dependency-free.
 *
 * What it caches: only build assets that never change once deployed
 * (/_next/static/*, which Next names by content hash, including next/font
 * files) and the app icons. Nothing else.
 *
 * What it never caches: pages, React Server Component payloads, /api/*,
 * server actions (POST) or anything from another origin. Every page in Stow
 * is rendered per user and per workspace, so serving one from a cache could
 * show stale stock or another account's data after a sign-out or workspace
 * switch. Pages always come from the network; if the network is down the
 * user gets /offline.html instead of the browser's error page.
 *
 * Bump VERSION to drop every cache this worker made.
 */
const VERSION = "v1"
const CACHE = `stow-static-${VERSION}`
const OFFLINE_URL = "/offline.html"
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"]
/** Old hashed chunks pile up across deploys; keep the newest this many. */
const MAX_ENTRIES = 200

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" })))
      )
      .then(() => self.skipWaiting())
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith("stow-") && key !== CACHE)
          .map((key) => caches.delete(key))
      )
      // Lets page loads start on the network while the worker boots.
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable()
      }
      await self.clients.claim()
    })()
  )
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(event))
    return
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/")
  ) {
    event.respondWith(cacheFirst(request))
  }
  // Everything else (RSC payloads, /api/*, /_next/image, metadata routes)
  // goes straight to the network with no worker involvement.
})

/** Pages: always the network, never stored. The offline page if it fails. */
async function networkFirstPage(event) {
  try {
    const preloaded = await event.preloadResponse
    if (preloaded) return preloaded
    return await fetch(event.request)
  } catch {
    const offline = await caches.match(OFFLINE_URL)
    return offline ?? Response.error()
  }
}

/** Immutable assets: from the cache if present, else fetched and stored. */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  if (cached) return cached

  const response = await fetch(request)
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone())
    trim(cache)
  }
  return response
}

async function trim(cache) {
  const keys = await cache.keys()
  const extra = keys.length - MAX_ENTRIES
  for (let i = 0; i < extra; i++) {
    const url = new URL(keys[i].url)
    if (!PRECACHE.includes(url.pathname)) await cache.delete(keys[i])
  }
}
