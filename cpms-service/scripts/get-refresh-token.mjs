/**
 * One-off helper: exchanges a Google OAuth consent for a refresh token you can
 * paste into MAIL_REFRESH_TOKEN.
 *
 * Run from the cpms-service directory:
 *
 *   npm run mail:token
 *
 * Needs MAIL_CLIENT_ID and MAIL_CLIENT_SECRET already in .env. Create them at
 * console.cloud.google.com -> APIs & Services -> Credentials -> Create
 * credentials -> OAuth client ID -> Web application, and add this exact
 * redirect URI to that client:
 *
 *   http://localhost:4567/oauth2callback
 *
 * No googleapis dependency: the two HTTP calls are done with fetch.
 */
import 'dotenv/config';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

const PORT = Number(process.env.MAIL_OAUTH_PORT) || 4567;
const REDIRECT_URI = `http://localhost:${PORT}/oauth2callback`;

// SMTP needs the full mail scope. The narrower gmail.send scope works only
// with the Gmail API, not with SMTP XOAUTH2 — using it here fails at login
// with an unhelpful "Username and Password not accepted".
const SCOPE = 'https://mail.google.com/';

const clientId = process.env.MAIL_CLIENT_ID;
const clientSecret = process.env.MAIL_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error(
    'MAIL_CLIENT_ID and MAIL_CLIENT_SECRET must be set in cpms-service/.env first.',
  );
  process.exit(1);
}

const state = randomBytes(16).toString('hex');

const consentUrl =
  'https://accounts.google.com/o/oauth2/v2/auth?' +
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPE,
    // offline + consent together are what guarantee a refresh_token comes
    // back. Without prompt=consent Google omits it on repeat authorisations.
    access_type: 'offline',
    prompt: 'consent',
    state,
  });

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname !== '/oauth2callback') {
    res.writeHead(404).end('Not found');
    return;
  }

  const reply = (status, message) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(message);
  };

  if (url.searchParams.get('error')) {
    reply(400, `Authorisation failed: ${url.searchParams.get('error')}`);
    console.error(`\nDenied: ${url.searchParams.get('error')}`);
    server.close();
    process.exitCode = 1;
    return;
  }

  if (url.searchParams.get('state') !== state) {
    reply(400, 'State mismatch — ignoring this response.');
    console.error('\nState mismatch: the response did not come from this run.');
    server.close();
    process.exitCode = 1;
    return;
  }

  const code = url.searchParams.get('code');
  if (!code) {
    reply(400, 'No code in the callback.');
    return;
  }

  try {
    const token = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    });

    const body = await token.json();

    if (!token.ok) {
      reply(500, 'Token exchange failed — see the terminal.');
      console.error('\nToken exchange failed:', JSON.stringify(body, null, 2));
      server.close();
      process.exitCode = 1;
      return;
    }

    if (!body.refresh_token) {
      reply(500, 'No refresh token returned — see the terminal.');
      console.error(
        '\nGoogle returned no refresh_token. This happens when the account has\n' +
          'already authorised this client. Revoke it at\n' +
          '  https://myaccount.google.com/permissions\n' +
          'and run this again.',
      );
      server.close();
      process.exitCode = 1;
      return;
    }

    reply(200, 'Done. Copy the refresh token from your terminal, then close this tab.');

    console.log('\nAdd this to cpms-service/.env:\n');
    console.log(`MAIL_REFRESH_TOKEN=${body.refresh_token}\n`);
    if (body.scope && !body.scope.includes('https://mail.google.com/')) {
      console.warn(
        `Warning: granted scope is "${body.scope}", which will not work for SMTP.\n`,
      );
    }
    console.log(
      'Keep it secret — it grants mailbox access until you revoke it at\n' +
        'https://myaccount.google.com/permissions\n',
    );
  } catch (err) {
    reply(500, 'Token exchange errored — see the terminal.');
    console.error('\nToken exchange errored:', err);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

server.listen(PORT, () => {
  console.log('Open this URL in a browser signed in as the sending account:\n');
  console.log(`  ${consentUrl}\n`);
  console.log(`Waiting for the redirect to ${REDIRECT_URI} ...`);
});
