"use client"

import { usePathname } from "next/navigation"

import { ThemeToggle } from "@/components/theme-toggle"
import { SidebarTrigger } from "@/components/ui/sidebar"

const TITLES: Record<string, string> = {
  dashboard: "Dashboard",
  inventory: "Inventory",
  purchases: "Purchases",
  suppliers: "Suppliers",
  orders: "Orders",
  customers: "Customers",
  team: "Team",
  reports: "Reports",
  settings: "Settings",
  workspace: "Workspace",
}

function titleFromPath(pathname: string) {
  const segment = pathname.split("/").filter(Boolean)[0] ?? "dashboard"
  return TITLES[segment] ?? segment.replace(/-/g, " ")
}

export function SiteHeader() {
  const pathname = usePathname()

  return (
    <header className="sticky top-0 z-20 flex h-(--header-height) shrink-0 items-center border-b border-border/70 bg-background/80 backdrop-blur-md md:rounded-t-xl">
      <div className="flex w-full items-center gap-2 px-4 lg:px-6">
        <SidebarTrigger className="-ml-1.5 rounded-full text-muted-foreground" />
        <h1 className="text-sm font-medium">{titleFromPath(pathname)}</h1>

        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
