/**
 * `{ ok }` so a section can render a notice instead of crashing when a
 * service is down. Same shape the server-side loaders in lib/<area>/data.ts
 * return; kept here, free of "server-only", so browser code can name it.
 */
export type Loaded<T> = { ok: true; data: T } | { ok: false; error: string }

/** Query parameters a resource accepts. Empty values are dropped. */
export type ResourceParams = Record<string, string | number | undefined>
