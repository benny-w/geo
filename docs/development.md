# Developer guide

[README](../README.md) · [User guide](user-guide.md) · [Architecture](architecture.md)

The app uses vanilla TypeScript, Vite, and Canvas 2D. For using the hosted app,
start with the [user guide](user-guide.md).

## Run locally

Use Node.js 20.19+ in the 20.x series, or 22.12+.

```sh
npm ci
npm run dev
```

Open the address printed by Vite, including the `/geo/` path.

## Validate changes

```sh
npm test
npm run build
```

Tests cover geometry, the language, documents, rendering, and interactions. They
run sequentially with a 256 MiB JavaScript heap limit per process. Browser fixtures
check behavior; they do not verify real browser layout.

The build checks the core modules without DOM types, checks the full TypeScript
app, then builds `dist/`. To serve that production build locally:

```sh
npm run preview
```

Read [AGENTS.md](../AGENTS.md) for project conventions and required checks, and
[Architecture](architecture.md) for the module map and evaluation model. Keep
user-facing documentation organized by task: the README introduces the app, the
user guide explains workflows, and the tool and language references hold details.

## Publish to GitHub Pages

The hosted app is configured for [benny-w.github.io/geo](https://benny-w.github.io/geo/)
from the [benny-w/geo](https://github.com/benny-w/geo) repository.

In the repository's **Settings → Pages**, set **Build and deployment → Source** to
**GitHub Actions**. The [deployment workflow](../.github/workflows/deploy.yml)
installs dependencies, tests, builds, and publishes `dist/` when changes are pushed
to `main`. Publishing runs in a separate job after the build artifact is uploaded;
a failed deployment can be retried without rerunning tests and the build.
The workflow can also run manually from the **Actions** tab.

Vite's base path is `/geo/`, including during development and production previews.
If the repository name or hosting path changes, update
[vite.config.ts](../vite.config.ts). Icons, fonts, and demo projects are bundled
with the published app.
