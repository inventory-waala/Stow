/** One label/amount row of an order's or purchase's totals. */
export function Figure({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? "font-medium" : "text-muted-foreground"}>{label}</dt>
      <dd className={`font-mono tabular ${strong ? "text-base font-medium" : ""}`}>{value}</dd>
    </div>
  )
}

/** "18.0000" → "18" so a whole rate reads cleanly in a label. */
export function trimRate(rate: string): string {
  const n = Number(rate)
  return Number.isFinite(n) ? String(n) : rate
}
