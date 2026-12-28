import { LOCALE } from "./locale"

/**
 * Date formatting with a pinned locale.
 *
 * Calling `toLocaleDateString()` with no locale asks the *runtime* for its
 * default. Node and the browser rarely agree, so a date rendered on the server
 * and hydrated on the client produces two different strings and React throws
 * a hydration mismatch — "26/12/2026" against "12/26/2026".
 *
 * Passing `undefined` as the locale is the same bug: it means "use the
 * runtime default", not "use a sensible one".
 *
 * See ./locale for why the locale is pinned and which one. Anything here is
 * safe to render on either side of the boundary.
 */
const DATE_LOCALE = LOCALE

/** Accepts the ISO strings the services return, or a Date. */
type DateInput = string | number | Date

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value)
}

/** 26/12/2026 */
export function formatDate(value: DateInput): string {
  return toDate(value).toLocaleDateString(DATE_LOCALE)
}

/** 26 Dec 2026 — unambiguous, for anywhere the order of day and month matters. */
export function formatDateMedium(value: DateInput): string {
  return toDate(value).toLocaleDateString(DATE_LOCALE, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

/** 26 Dec 2026, 10:28 pm */
export function formatDateTime(value: DateInput): string {
  return toDate(value).toLocaleString(DATE_LOCALE, {
    dateStyle: "medium",
    timeStyle: "short",
  })
}
