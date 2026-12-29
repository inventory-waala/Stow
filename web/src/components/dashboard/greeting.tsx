"use client"

import { useResource } from "@/lib/data/use-resource"
import { PageHeader } from "@/components/layout/page-header"

function greeting(hour: number) {
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}

/**
 * The dashboard's title row. Rendered only in the browser (it sits in the
 * page's <PageBoundary>), so the greeting and date follow the user's own
 * clock.
 */
export function DashboardGreeting() {
  const user = useResource("me")
  const now = new Date()
  const firstName = user.ok ? user.data.name?.trim().split(/\s+/)[0] : undefined
  const hello = greeting(now.getHours())
  const date = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })

  return (
    <PageHeader
      title={firstName ? `${hello}, ${firstName}` : hello}
      description={`${date} · Main warehouse`}
    />
  )
}
