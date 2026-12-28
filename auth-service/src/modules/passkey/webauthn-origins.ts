/**
 * Which web origins may run passkey ceremonies, and the relying party ID each
 * one uses.
 *
 * A passkey is bound to an RP ID, and the browser refuses to create or use one
 * unless that RP ID equals the page's host or a parent domain of it. So a single
 * hardcoded RP ID only works on one host: `localhost` breaks the moment the app
 * is opened through a dev tunnel or on the live site. Instead, the web app tells
 * us which origin the user is on, we check it against this allowlist, and we use
 * that origin's host as the RP ID for the whole ceremony.
 *
 * Configure with WEBAUTHN_ORIGINS, a comma-separated list. An entry may start
 * its host with `*.` to allow any subdomain, which is handy for tunnels whose
 * address changes, e.g.
 *
 *   WEBAUTHN_ORIGINS=http://localhost:3000,https://*.devtunnels.ms
 *
 * Prefer exact origins in production. WEBAUTHN_RP_ID, when set, overrides the
 * RP ID for every origin on that domain (e.g. `example.com` so passkeys work on
 * both app.example.com and example.com); origins on other hosts keep their own
 * host. WEBAUTHN_EXPECTED_ORIGIN is still read for older .env files.
 */

export interface PasskeyOrigin {
  origin: string;
  rpID: string;
}

interface AllowedEntry {
  protocol: string;
  /** Exact host, or the suffix after `*.` for a wildcard entry. */
  host: string;
  port: string;
  wildcard: boolean;
  /** The entry as written, for exact entries only. */
  exact?: string;
}

const DEFAULT_ORIGINS = 'http://localhost:3000';

function parseEntry(raw: string): AllowedEntry | null {
  const value = raw.trim().replace(/\/+$/, '');
  if (!value) return null;

  const wildcard = /^[a-z]+:\/\/\*\./i.test(value);
  try {
    // URL cannot parse `*.` in a host, so swap it for a placeholder label.
    const url = new URL(wildcard ? value.replace('*.', 'wildcard.') : value);
    const host = wildcard
      ? url.hostname.replace(/^wildcard\./, '')
      : url.hostname;
    return {
      protocol: url.protocol,
      host: host.toLowerCase(),
      port: url.port,
      wildcard,
      exact: wildcard ? undefined : url.origin,
    };
  } catch {
    return null;
  }
}

export class WebAuthnOrigins {
  private readonly entries: AllowedEntry[];
  private readonly rpIDOverride?: string;

  constructor(
    origins = process.env.WEBAUTHN_ORIGINS ||
      process.env.WEBAUTHN_EXPECTED_ORIGIN ||
      DEFAULT_ORIGINS,
    rpID = process.env.WEBAUTHN_RP_ID,
  ) {
    this.entries = origins
      .split(',')
      .map(parseEntry)
      .filter((e): e is AllowedEntry => e !== null);
    this.rpIDOverride = rpID?.trim().toLowerCase() || undefined;
  }

  /** The allowlist as configured, for error messages and logs. */
  describe(): string {
    return this.entries
      .map(
        (e) =>
          e.exact ??
          `${e.protocol}//*.${e.host}${e.port ? `:${e.port}` : ''}`,
      )
      .join(', ');
  }

  /**
   * Resolves the origin a ceremony runs on. With no origin given (older
   * clients, scripts) the first exact entry is used, as before. Returns null
   * when the origin is not allowed.
   */
  resolve(origin?: string | null): PasskeyOrigin | null {
    if (!origin) {
      const first = this.entries.find((e) => e.exact);
      return first?.exact ? this.toPasskeyOrigin(new URL(first.exact)) : null;
    }

    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      return null;
    }
    const host = url.hostname.toLowerCase();

    const allowed = this.entries.some((e) => {
      if (e.protocol !== url.protocol || e.port !== url.port) return false;
      return e.wildcard ? host.endsWith(`.${e.host}`) : host === e.host;
    });

    return allowed ? this.toPasskeyOrigin(url) : null;
  }

  private toPasskeyOrigin(url: URL): PasskeyOrigin {
    const host = url.hostname.toLowerCase();
    const override = this.rpIDOverride;
    const rpID =
      override && (host === override || host.endsWith(`.${override}`))
        ? override
        : host;
    return { origin: url.origin, rpID };
  }
}
