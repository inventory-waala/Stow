"use client"

import { useEffect } from "react"

/**
 * Registers /sw.js (see public/sw.js) so phones can install Stow from the
 * browser and get an offline screen instead of an error page.
 *
 * Production only: in `next dev` a worker would hold on to assets between
 * reloads and make hot reload confusing.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return
    if (!("serviceWorker" in navigator)) return

    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // Installing is a nice-to-have; the app works without it.
        })
    }

    if (document.readyState === "complete") register()
    else window.addEventListener("load", register, { once: true })
    return () => window.removeEventListener("load", register)
  }, [])

  return null
}
