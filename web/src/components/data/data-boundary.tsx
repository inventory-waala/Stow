"use client"

import { Suspense, useSyncExternalStore } from "react"

import { StowLoader } from "@/components/brand/stow-loader"

const noSubscribe = () => () => {}

/**
 * Suspense for a section that loads its data in the browser, with Stow's
 * loader as the fallback.
 *
 * The server render, and the first client render while hydrating, show the
 * fallback: data lives in the browser, so there is nothing to fetch on the
 * server. Right after, the section renders for real and suspends until its
 * data arrives.
 */
export function DataBoundary({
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

