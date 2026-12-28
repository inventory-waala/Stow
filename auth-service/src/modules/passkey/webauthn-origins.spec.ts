import { WebAuthnOrigins } from './webauthn-origins';

describe('WebAuthnOrigins', () => {
  const tunnel = 'https://k3x9-3000.inc1.devtunnels.ms';

  it('uses each allowed origin host as its RP ID', () => {
    const origins = new WebAuthnOrigins(
      'http://localhost:3000,https://*.devtunnels.ms',
      '',
    );

    expect(origins.resolve('http://localhost:3000')).toEqual({
      origin: 'http://localhost:3000',
      rpID: 'localhost',
    });
    expect(origins.resolve(tunnel)).toEqual({
      origin: tunnel,
      rpID: 'k3x9-3000.inc1.devtunnels.ms',
    });
  });

  it('falls back to the first exact origin when none is given', () => {
    const origins = new WebAuthnOrigins(
      'https://*.devtunnels.ms,http://localhost:3000',
      '',
    );
    expect(origins.resolve()).toEqual({
      origin: 'http://localhost:3000',
      rpID: 'localhost',
    });
  });

  it('rejects origins that are not listed', () => {
    const origins = new WebAuthnOrigins(
      'http://localhost:3000,https://*.devtunnels.ms',
      '',
    );
    expect(origins.resolve('https://evil.example')).toBeNull();
    // Scheme and port must match too.
    expect(origins.resolve('http://k3x9-3000.inc1.devtunnels.ms')).toBeNull();
    expect(origins.resolve('http://localhost:4000')).toBeNull();
    // A wildcard does not match the bare suffix or a look-alike domain.
    expect(origins.resolve('https://devtunnels.ms')).toBeNull();
    expect(origins.resolve('https://evildevtunnels.ms')).toBeNull();
    expect(origins.resolve('not a url')).toBeNull();
  });

  it('applies WEBAUTHN_RP_ID only to hosts on that domain', () => {
    const origins = new WebAuthnOrigins(
      'https://app.stow.example,http://localhost:3000',
      'stow.example',
    );
    expect(origins.resolve('https://app.stow.example')?.rpID).toBe(
      'stow.example',
    );
    expect(origins.resolve('http://localhost:3000')?.rpID).toBe('localhost');
  });

  it('keeps working with the old single WEBAUTHN_EXPECTED_ORIGIN value', () => {
    const origins = new WebAuthnOrigins('http://localhost:3000/', 'localhost');
    expect(origins.resolve()).toEqual({
      origin: 'http://localhost:3000',
      rpID: 'localhost',
    });
  });
});
