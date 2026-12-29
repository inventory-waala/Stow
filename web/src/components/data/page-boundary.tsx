"use client"

import { Suspense, useSyncExternalStore } from "react"

import { StowLoader } from "@/components/brand/stow-loader"

const noSubscribe = () => () => {}

/**
 * A page's one loading state. Everything on the page that reads data in the
 * browser goes inside a single <PageBoundary>, so the page shows the loader
 * once instead of one per section.
 *
 * The server render, and the first client render while hydrating, show the
 * fallback: data lives in the browser, so there is nothing to fetch on the
 * server. Right after, the page renders for real and suspends until its data
 * arrives. Sections nested anywhere below suspend against this same boundary
 * — React retries the subtree without committing, so a section that only
 * learns what to fetch once its parent resolved keeps the one loader up
 * rather than replacing it with a second one.
 *
 * <PageData> belongs outside it: it is a server component, and the server
 * render here drops its children, so its `await connection()` would never run
 * and the page would go static.
 */
export function PageBoundary({
  children,
  fallback = <StowLoader />,
}: {
  children: React.ReactNode
  fallback?: React.ReactNode
}) {
  const inBrowser = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false
  )
  if (!inBrowser) return fallback
  return <Suspense fallback={fallback}>{children}</Suspense>
}
