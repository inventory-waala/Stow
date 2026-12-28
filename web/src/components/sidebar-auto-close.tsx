"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"

import { useSidebar } from "@/components/ui/sidebar"

/**
 * Closes the mobile sidebar whenever the route changes.
 *
 * On a phone the sidebar is a sheet covering the page, so leaving it open
 * after a tap hides the page the user just asked for. The nav buttons do call
 * `useDismissSidebar` on click, but that only covers taps that land on a nav
 * button: the logo, the workspace switcher, the account menu and the browser's
 * own back and forward buttons all navigate without one. Watching the
 * pathname catches every one of them, including a tap whose handler never
 * fires because of how the button merges props into its rendered Link.
 *
 * Desktop is untouched — there the sidebar is part of the layout and must stay
 * however the user left it.
 */
export function SidebarAutoClose() {
  const pathname = usePathname()
  const { isMobile, openMobile, setOpenMobile } = useSidebar()

  useEffect(() => {
    // Reacting to the URL, which is state owned outside React. The guard keeps
    // this to one render, and only on navigations that actually had it open.
    if (isMobile && openMobile) setOpenMobile(false)
    // `openMobile` is deliberately not a dependency: this should fire when the
    // route changes, not when the user opens the sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, isMobile, setOpenMobile])

  return null
}
