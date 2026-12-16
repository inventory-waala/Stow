# Inventory Monorepo

This repository uses a monorepo layout for development consistency, while deployment remains microservice based.

## Architecture model

- Monorepo for source control, dependency orchestration, and shared developer workflows.
- Independent microservice deployment for build, containerization, and runtime.

Each service is deployed separately and owns its own runtime configuration.

## Root responsibilities

The root is used for workspace level orchestration:

- npm workspaces definition
- shared scripts for build, lint, test, and formatting
- task pipelines and caching in turbo.json
- shared TypeScript baseline in tsconfig.base.json
- global ignore and repo level documentation

The root is not a deployable service.

## Service responsibilities

Each deployable service should contain its own:

- package.json
- Dockerfile
- environment templates and service config
- service specific build and test scripts

This keeps deployment boundaries clean and supports independent releases.

## Running from root

Tasks are orchestrated by [Turborepo](https://turborepo.dev) (`turbo.json`). Each service keeps its own scripts in its package.json; Turborepo runs them across the workspace, in dependency order, with caching and a terminal UI.

```bash
npm install
npm run dev          # every service in watch mode, in one Turborepo TUI
npm run build        # build every service (runs prisma:generate first where needed)
npm run start        # build, then run every service in production mode
npm run test
npm run lint
npm run format
```

In the TUI, use the arrow keys to pick a service's log, `m` to list the other keybinds, and `Ctrl+C` to stop everything.

Run one service, or a few:

```bash
npm run start:auth:dev            # also: web, inventory, vendor, transaction, gateway
npx turbo run dev --filter=auth-service --filter=web
```

Default ports in dev: web 3000, auth 3001, inventory 3002, vendor 3003, transaction 3004, api-gateway 8080. Each service still reads its own `.env` (copy its `.env.example`). Prisma clients are generated automatically before `dev`, `build` and `test`.

## Deploying services

Deploy per service, not from root. Apps are hosted on Cloudflare and deployed by GitHub Actions, one app at a time: CI builds and tests only the apps a change touches, and the Cloudflare workflow deploys each changed app that is set up for it. See [docs/deploy-cloudflare.md](docs/deploy-cloudflare.md) for the secrets to add, which apps are ready, and how to move the next one over.

## Onboarding a new service

1. Create the service folder.
2. Add package.json and service scripts (`dev`, `build`, `start:prod`, and `test`, `lint` where relevant), and list the folder in the root `workspaces`.
3. Add Dockerfile and runtime configuration.
4. If TypeScript based, extend ../tsconfig.base.json.
5. Add CI path filters so only changed services deploy.
