import { cn } from "@/lib/utils"
import { STOW_BOX, STOW_DOT, STOW_LID } from "@/components/brand/logo"

/**
 * The mark, drawing itself on a loop: box, lid, then the thing being stowed
 * dropping in. Same geometry as the static mark — it is imported, not copied.
 *
 * The strokes are staggered rather than drawn together, because the lid
 * starts where the box's top edge ends and reads as one continuous gesture
 * when it follows a beat later. Keyframes live in globals.css.
 */
function AnimatedMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("stow-loader-mark", className)}
    >
      <path d={STOW_BOX} pathLength={1} className="stow-loader-stroke" />
      <path
        d={STOW_LID}
        pathLength={1}
        className="stow-loader-stroke"
        style={{ animationDelay: "0.16s" }}
      />
      <circle
        {...STOW_DOT}
        fill="currentColor"
        stroke="none"
        className="stow-loader-dot"
      />
    </svg>
  )
}

/**
 * The one loading state in the app, so a wait looks the same wherever it
 * happens. `page` fills a route's content area; `inline` sits inside a panel
 * or a button-height row.
 *
 * The label is what screen readers announce — the mark itself is decorative,
 * and a spinner with no accessible name is a silent wait.
 */
export function StowLoader({
  label = "Loading",
  variant = "page",
  className,
}: {
  /** Announced to assistive tech, and shown under the mark on `page`. */
  label?: string
  variant?: "page" | "inline"
  className?: string
}) {
  if (variant === "inline") {
    return (
      <span
        role="status"
        aria-live="polite"
        className={cn("inline-flex items-center gap-2 text-muted-foreground", className)}
      >
        <AnimatedMark className="size-4 text-brand" />
        <span className="text-sm">{label}</span>
      </span>
    )
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex min-h-[18rem] flex-col items-center justify-center gap-4 py-12",
        className
      )}
    >
      <AnimatedMark className="size-10 text-brand" />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}

/**
 * The same loader filling the viewport, for waits that happen before any
 * chrome exists to put it inside — the first paint of a route group, mainly.
 */
export function StowLoaderScreen({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-background">
      <StowLoader label={label} className="min-h-0 py-0" />
    </div>
  )
}
