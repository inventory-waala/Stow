"use client"

import { useSyncExternalStore } from "react"
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import { useTheme } from "next-themes"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

const noSubscribe = () => () => {}

const CHOICES = [
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
  { value: "system", label: "System", Icon: MonitorIcon },
] as const

/**
 * Light, dark, or whatever the device is set to.
 *
 * Three options rather than the two-state switch this replaces, because
 * `enableSystem` is on: following the device is a state someone can be in, and
 * a switch has nowhere to show it.
 *
 * The choice is read from localStorage in the browser, so it is unknown while
 * the server renders and on the first client render. Until it is known nothing
 * is marked as selected, which keeps the two renders matching and avoids
 * showing the wrong option as current for a frame.
 */
export function ThemeChoice() {
  const { theme, setTheme } = useTheme()
  // False on the server and through hydration, true from the next render on —
  // the same trick <PageBoundary> uses to tell the two apart.
  const ready = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false
  )

  return (
    <ToggleGroup
      variant="outline"
      spacing={0}
      aria-label="Theme"
      disabled={!ready}
      value={ready && theme ? [theme] : []}
      onValueChange={(next) => {
        // Single-select, so pressing the option already chosen hands back an
        // empty array. "No theme" is not a state this app has.
        const picked = next[0]
        if (typeof picked === "string") setTheme(picked)
      }}
      className="w-full sm:w-fit sm:justify-self-end"
    >
      {CHOICES.map(({ value, label, Icon }) => (
        <ToggleGroupItem key={value} value={value} className="flex-1 gap-2 sm:flex-none">
          <Icon className="size-4" strokeWidth={1.75} />
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
