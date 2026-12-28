import { cn } from "@/lib/utils"

/**
 * The phone half of every table in the app.
 *
 * Tables with more than about four columns don't survive a 390px viewport:
 * either they overflow into a horizontal scroller nobody discovers, or the
 * columns squeeze until every cell wraps to three lines. So each table renders
 * twice — a stack of cards below `sm`, the real table from `sm` up — and these
 * are the pieces the card half is built from. Both halves show the same
 * fields; nothing is hidden from phones.
 */

/** The card stack. Hidden from `sm` up, where the table takes over. */
export function CardList({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <ul
      className={cn(
        "divide-y divide-border/70 border-t border-border/70 sm:hidden",
        className
      )}
    >
      {children}
    </ul>
  )
}

/** One row of the table, as a card. */
export function Card({
  children,
  className,
  ...rest
}: React.ComponentProps<"li">) {
  return (
    <li className={cn("space-y-1.5 p-4", className)} {...rest}>
      {children}
    </li>
  )
}

/** Card's top line: title on the left, a pill or amount on the right. */
export function CardTop({ children }: { children: React.ReactNode }) {
  return <div className="flex items-start justify-between gap-3">{children}</div>
}

/**
 * The numeric fields of a row, laid out in columns. Two or three read well on
 * a phone; four only when the values are short.
 */
export function StatGrid({
  cols = 3,
  children,
  className,
}: {
  cols?: 2 | 3 | 4
  children: React.ReactNode
  className?: string
}) {
  return (
    <dl
      className={cn(
        "grid gap-2 pt-0.5 text-sm",
        cols === 2 && "grid-cols-2",
        cols === 3 && "grid-cols-3",
        cols === 4 && "grid-cols-4",
        className
      )}
    >
      {children}
    </dl>
  )
}

/** One label-over-value pair inside a `StatGrid`. */
export function Stat({
  label,
  value,
  className,
}: {
  label: string
  value: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="tabular truncate font-medium">{value}</dd>
    </div>
  )
}

/**
 * Secondary facts, run together on one wrapping line with middots — dates,
 * codes, counts that don't earn a column of their own.
 */
export function MetaLine({
  items,
  className,
}: {
  items: React.ReactNode[]
  className?: string
}) {
  const shown = items.filter(Boolean)
  if (!shown.length) return null
  return (
    <div
      className={cn(
        "flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted-foreground",
        className
      )}
    >
      {shown.map((item, i) => (
        <span key={i} className="contents">
          {i > 0 ? <span aria-hidden>·</span> : null}
          <span className="min-w-0">{item}</span>
        </span>
      ))}
    </div>
  )
}

/** Wraps the real table so it only shows from `sm` up. */
export function TableWrap({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "hidden overflow-x-auto border-t border-border/70 sm:block",
        className
      )}
    >
      {children}
    </div>
  )
}
