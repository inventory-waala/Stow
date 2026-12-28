import "server-only"
import { headers } from "next/headers"

/**
 * The origin the user's browser is on (scheme, host and port), as seen by a
 * Server Action.
 *
 * Passkeys are bound to the page's host, so auth-service needs this to build
 * options the browser will accept. Tunnels and proxies (VS Code / Microsoft
 * dev tunnels, ngrok, Cloudflare) forward to the local server and name the
 * public host in `x-forwarded-host`; dev tunnels also rewrite `Origin` to the
 * local address, so that header can't be trusted for this.
 *
 * auth-service only accepts origins listed in its WEBAUTHN_ORIGINS, so a
 * spoofed header can't make it issue options for an arbitrary site.
 */
export async function getRequestOrigin(): Promise<string | undefined> {
  const h = await headers()
  const first = (value: string | null) => value?.split(",")[0]?.trim() || undefined

  const host = first(h.get("x-forwarded-host")) ?? first(h.get("host"))
  if (!host) return undefined

  const forwardedProto = first(h.get("x-forwarded-proto"))
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
  const proto = forwardedProto ?? (isLocal ? "http" : "https")

  return `${proto}://${host}`
}
