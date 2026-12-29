import { connection } from "next/server"

import { PageDataClient, type Preload } from "./page-data-client"

/**
 * Put first on every page that loads data in the browser. It makes the page
 * render per request (so a save that revalidates it reaches the browser),
 * and starts the page's requests before any section renders.
 */
export async function PageData({ preload }: { preload?: Preload }) {
  await connection()
  return <PageDataClient stamp={crypto.randomUUID()} preload={preload} />
}
