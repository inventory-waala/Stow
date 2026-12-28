/**
 * The one locale every formatted date, time and number in the app is rendered
 * with, on both sides of the server/client boundary.
 *
 * Leaving the locale out — or passing `undefined`, which means the same thing
 * — asks the *runtime* for its default. Node and the browser rarely agree, so
 * the same value renders two ways and React reports a hydration mismatch:
 *
 *   dates    server 26/12/2026   client 12/26/2026
 *   money    server ₹1,25,00,000.50   client ₹12,500,000.50
 *
 * en-IN because the business is Indian: day before month, and lakh/crore
 * grouping. It is also what this project's Node already resolves to, so
 * pinning it changes the server's output in no way at all.
 */
export const LOCALE = "en-IN"
