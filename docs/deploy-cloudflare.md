# Deploying to Cloudflare

Each app deploys to Cloudflare on its own, from GitHub Actions. `cloudflare.yml` replaces the earlier single `deploy.yml`, which ran `wrangler deploy` from the repository root and so failed: the root is a workspace, not an app. Apps move over one at a time: an app joins the deploy pipeline once its folder has a `wrangler.jsonc` and a `deploy` script. Until then the pipeline skips it.

## What runs when

| Workflow | When | What it does |
| --- | --- | --- |
| `CI` (`.github/workflows/ci.yml`) | every pull request, every push to `main` | `turbo run build/test/lint --affected`: builds and tests only the apps the change touches. Test and lint report but don't block yet. |
| `Cloudflare` (`.github/workflows/cloudflare.yml`) | pull request | For each changed app that is set up for Cloudflare: builds its Cloudflare bundle and runs `wrangler deploy --dry-run`. Nothing is deployed. |
| `Cloudflare` | push to `main` | Deploys each changed app that is set up for Cloudflare, one at a time. |
| `Cloudflare` | Actions > Cloudflare > Run workflow | Deploys the app you name (folder name, e.g. `web`), or `all`. |

A change to a root file (`package.json`, `package-lock.json`, `turbo.json`, `tsconfig.base.json`, `libs/`) counts as a change to every app.

`.github/scripts/deployable-apps.sh` decides which apps are set up and which changed. Run it locally to see: `.github/scripts/deployable-apps.sh all`.

## One-time setup in GitHub

In the repository's **Settings > Secrets and variables > Actions**:

| Name | Kind | What it is |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Secret | A Cloudflare API token made from the "Edit Cloudflare Workers" template. |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Your Cloudflare account ID (Workers & Pages overview, right side). |
| `NEXT_PUBLIC_SITE_URL` | Variable | The web app's public URL, e.g. `https://stow-web.<subdomain>.workers.dev`. Built into the browser code. |

Without the two secrets, deploys on `main` are skipped with a notice rather than failing. Real deploys run in a GitHub environment called `production`; add required reviewers to it under **Settings > Environments** if you want to approve each deploy.

The existing Cloudflare Git integration (the "Workers Builds: stow" check) fails on every commit, including on `main`; its logs are only in the Cloudflare dashboard. It most likely builds from the repository root, which is not an app. Once these workflows deploy, that integration can be disconnected in the Cloudflare dashboard (Workers & Pages > stow > Settings > Build). The web Worker here is named `stow-web`, so it doesn't collide with the existing `stow` Worker.

## Status by app

| App | Cloudflare target | Ready? |
| --- | --- | --- |
| `web` (Next.js 16.5) | Worker, built with [OpenNext](https://opennext.js.org/cloudflare) | Set up in this repo. Needs the services' URLs before pages that load data work. |
| `auth-service` (NestJS + Prisma) | Container | Not yet. See below. |
| `inventory-service` (NestJS + Prisma) | Container | Not yet. See below. |
| `vendor-service` (NestJS + Prisma) | Container | Not yet. See below. |
| `transaction-service` (NestJS + Prisma) | Container | Not yet. See below. |
| `api-gateway` (Express proxy) | none for now | The web app calls the services directly and doesn't use the gateway, so it isn't deployed. |

### web

- `web/wrangler.jsonc` and `web/open-next.config.ts` configure the Worker. `npm run preview --workspace web` runs the Cloudflare build locally.
- Set `AUTH_SERVICE_URL`, `INVENTORY_SERVICE_URL`, `VENDOR_SERVICE_URL` and `TRANSACTION_SERVICE_URL` as variables on the `stow-web` Worker in the Cloudflare dashboard. `keep_vars` stops a deploy from removing them.
- For Import from Excel, add `OPENAI_API_KEY` as a secret on the `stow-web` Worker (and `OPENAI_MODEL` as a variable if you want another model).
- `src/proxy.ts` runs as Node.js middleware. OpenNext supports that, but marks it experimental on Cloudflare, so test sign-in and token refresh after the first deploy.
- OpenNext needs Next.js 16.4.5 or later. The lockfile pins 16.5.3; don't let it drop back below 16.4.5.

### NestJS services

These don't run as plain Workers today: they start an HTTP server with `app.listen`, read JWT keys from files, connect to Postgres over TCP, and auth-service also opens a gRPC port. [Cloudflare Containers](https://developers.cloudflare.com/containers/) run the same Node process unchanged inside a Docker image, with a small Worker in front that forwards requests to it.

What each service needs before it can join the pipeline:

1. **A hosted Postgres.** Cloudflare doesn't host Postgres. Any provider reachable over the internet works (Neon, Supabase, RDS and so on). The services already share one database with a schema each.
2. **The Workers Paid plan** ($5 a month). Containers aren't on the free plan. See [Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/).
3. **A `Dockerfile`** in the service folder, built from the repository root so the workspace lockfile and `libs/proto` are available.
4. **A `wrangler.jsonc` and a small Worker** (`src/worker.ts`) that declares the container with [`@cloudflare/containers`](https://www.npmjs.com/package/@cloudflare/containers) and forwards every request to it. `wrangler deploy` builds and pushes the image; GitHub's runners have Docker.
5. **Secrets passed to the container**: `DATABASE_URL`, and the JWT keys as text (an entrypoint writes them to the files the services read, since the code expects `JWT_KEYS_DIR` / `JWT_PUBLIC_KEY_PATH`).
6. **A `deploy` script** in its `package.json` (`wrangler deploy`) and a `deploy:check` script (`wrangler deploy --dry-run`).

Service-specific notes:

- **auth-service**: keep it at one container instance for now. Passkey challenges are held in memory, so a second instance, or a container that went to sleep between the two passkey steps, would fail that sign-in. The gRPC port isn't reachable through the Worker; nothing in the web app uses it.
- **inventory, vendor, transaction**: need only the public JWT key and `DATABASE_URL`, plus `CORS_ORIGINS` set to the web app's URL.
- Run `prisma migrate deploy` against the hosted database before the first deploy of each service.
