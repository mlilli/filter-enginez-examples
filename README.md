# Filter EngineZ — examples

> Demo applications, shared UI packages, and the design system for
> [Filter EngineZ](https://github.com/mlilli/filter-enginez), a generic, isomorphic, framework-agnostic TypeScript data
> filter engine.

| Field        | Value                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------- |
| **Author**   | Michael Lilli                                                                             |
| **Packages** | Private demonstrations — none are published to npm                                        |
| **License**  | Apache-2.0 — see [`LICENSE.md`](./LICENSE.md) and [`NOTICE.md`](./NOTICE.md)              |
| **Home**     | [filterenginez.com](https://filterenginez.com)                                            |
| **Engine**   | [`mlilli/filter-enginez`](https://github.com/mlilli/filter-enginez) — the 13 npm packages |

## What it is

This repository shows the engine working in seven demo apps, on six front-end stacks (SvelteKit in two versions), and
one server. Every app runs the same engine over the same three mock datasets (real estate, wine, books) from
`@filter-enginez/mock-data`, which is the point: the engine does not care which framework, state library, or runtime
sits on top of it.

The engine itself lives in [`filter-enginez`](https://github.com/mlilli/filter-enginez). Bugs in engine behavior belong
there; this repository is for the demos and the UI they share.

Both repositories were developed privately from May 2026; their public history begins with the first commit.

## Live demos

Every app runs on its own subdomain, built from `main` and running on synthetic data:

| Site                                                                     | What it is                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| [filterenginez.com](https://filterenginez.com)                           | The landing page: what the engine is, how to install it, links to the rest      |
| [filterenginez.com/how-it-works](https://filterenginez.com/how-it-works) | How the engine works: eight animated algorithms and a live in-browser benchmark |
| [filterenginez.com/compare](https://filterenginez.com/compare)           | One filter state, linked into every app that serves its dataset                 |
| [react-rtk.filterenginez.com](https://react-rtk.filterenginez.com)       | React + Redux Toolkit                                                           |
| [react.filterenginez.com](https://react.filterenginez.com)               | React, no Redux                                                                 |
| [svelte.filterenginez.com](https://svelte.filterenginez.com)             | SvelteKit 2, with server-side rendering and server-filtered routes              |
| [svelte3.filterenginez.com](https://svelte3.filterenginez.com)           | The same app on SvelteKit 3                                                     |
| [vue.filterenginez.com](https://vue.filterenginez.com)                   | Vue 3                                                                           |
| [angular.filterenginez.com](https://angular.filterenginez.com)           | Angular                                                                         |
| [vanilla.filterenginez.com](https://vanilla.filterenginez.com)           | Plain TypeScript, no framework                                                  |
| [docs.filterenginez.com](https://docs.filterenginez.com)                 | The documentation site                                                          |

Every page of every app carries the same header: the logomark and wordmark lead home to the landing page, the app's name
in the subtitle leads back to that app's own start page, and on desktop widths an "All demos" link opens the landing
page's list of demos. Each app's Compare button opens your current filter state on the comparison page, which links it
into all of them.

## Apps

| Package                                                             | What it is                                                                              | Run with           | Port  |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------ | ----- |
| [`examples-react-rtk`](./packages/examples-react-rtk/README.md)     | React + Redux Toolkit, with `redux-bridge`, `url-state-router`, and `worker-bridge`     | `pnpm dev:rtk`     | 24611 |
| [`examples-react-plain`](./packages/examples-react-plain/README.md) | React + `react-signals` + `url-state-router`, no Redux                                  | `pnpm dev:plain`   | 24613 |
| `examples-sveltekit`                                                | SvelteKit 2 over `svelte-signals`, with server-side rendering                           | `pnpm dev:svelte`  | 24612 |
| `examples-sveltekit3`                                               | The same app on SvelteKit 3: configured in `vite.config.ts`, reading `$app/state`       | `pnpm dev:svelte3` | 24619 |
| `examples-vue`                                                      | Vue 3 + Vue Router over `vue-signals`                                                   | `pnpm dev:vue`     | 24614 |
| [`examples-angular`](./packages/examples-angular/README.md)         | Angular (zoneless, standalone components) over `reactive-rxjs` + `angular-rxjs`         | `pnpm dev:angular` | 24610 |
| `examples-vanilla`                                                  | Plain TypeScript and hand-written DOM, over `reactive-signals` and the bare core        | `pnpm dev:vanilla` | 24615 |
| [`examples-server`](./packages/examples-server/README.md)           | Node CLI plus a small `node:http` endpoint: the same engine and JSON config, no browser | `pnpm dev:api`     | 24618 |
| `examples-docs`                                                     | Standalone documentation site: rule and algorithm reference, live playground            | `pnpm dev:docs`    | 24616 |
| `site`                                                              | `filterenginez.com`: the landing page, and the how-it-works and compare pages           | `pnpm dev:site`    | 24617 |

`pnpm dev` starts every app except the API server, which `pnpm dev:api` runs. Every dev server pins its port, so a
collision fails loudly; the canonical port map is in [`playwright.config.ts`](./playwright.config.ts).

## Shared packages

| Package                               | What it is                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `examples-shared`                     | Dataset-domain code shared by the apps: presentation and orchestration per dataset    |
| `react-ui`                            | Prop-driven React presentational components, with no engine or state-library imports  |
| `ui-styles`                           | Framework-agnostic component CSS on the brand tokens, used by every framework binding |
| [`brand`](./packages/brand/README.md) | Logomark, wordmark, three loaders, design tokens, and the bundled variable webfonts   |

The design system those packages implement — tokens, typography, components, previews — lives in
[`docs/branding/design-system/`](./docs/branding/design-system/README.md).

## Quick start

The apps install the engine as **packed tarballs from a sibling checkout**. Clone both repositories side by side, under
these exact directory names:

```bash
git clone https://github.com/mlilli/filter-enginez.git
git clone https://github.com/mlilli/filter-enginez-examples.git

corepack enable                               # activates the pnpm pinned in package.json

cd filter-enginez
pnpm install
bash scripts/pack-engine-tarballs.sh          # builds the engine, writes tmp/engine-tarballs/*.tgz
bash scripts/verify-tarball-imports.sh        # optional: proves every published entry point loads

cd ../filter-enginez-examples
pnpm install                                  # resolves @filter-enginez/* from ../filter-enginez/tmp/engine-tarballs/
pnpm dev:rtk                                  # or any app from the table above
```

The `overrides` block in [`pnpm-workspace.yaml`](./pnpm-workspace.yaml) is what points each `@filter-enginez/*`
dependency at its tarball.

The real-estate route's distance filter draws a map on [CARTO](https://carto.com/basemaps)'s "dark matter" basemap,
which CARTO serves only to requests that carry a basemap key. Each app's build reads it from `CARTO_BASEMAP_KEY`, or
from a `.env.local` at the repository root (gitignored):

```bash
echo 'CARTO_BASEMAP_KEY=your-key' > .env.local
```

The key must allow the host you browse from (`127.0.0.1` or `localhost` in development). Without one, every tile reads
"API KEY REQUIRED" and the rest of the app works as usual.

## Development

Node comes from [`.nvmrc`](./.nvmrc) (24.18 or newer) and pnpm from the `packageManager` field in `package.json`.
`pnpm install` also installs the Git hooks: pre-commit runs typecheck, lint-staged, and the tests for changed files;
pre-push runs typecheck and the full coverage run.

### Changing the engine

1. Make the change in `../filter-enginez` and run `bash scripts/pack-engine-tarballs.sh` there.
2. Run `pnpm install` here, without `--frozen-lockfile`: a re-packed tarball has a new integrity hash, so the lockfile
   has to move.

CI checks the engine out beside this repository at the commit recorded in [`.github/engine-ref`](./.github/engine-ref),
packs it, and installs with `--frozen-lockfile`. When you commit the engine change, run `bash scripts/pin-engine-ref.sh`
to record that commit, then re-pack and install, and commit `.github/engine-ref` together with `pnpm-lock.yaml`. The
script refuses an engine checkout with uncommitted changes.

### Checks

```bash
pnpm typecheck        # tsc across every package, the e2e suite, and the tooling
pnpm lint             # ESLint, zero warnings allowed
pnpm lint:markdown    # markdownlint
pnpm prettier:check   # formatting
pnpm cspell           # spelling (American English)
pnpm test             # Vitest
pnpm test:coverage    # Vitest with the coverage thresholds
pnpm test:frameworks  # the Vue, SvelteKit 2 and 3 and Angular component tests, under their own runners
pnpm build            # build every app and package
pnpm size             # brand bundle-size budgets (after a build)
pnpm test:e2e         # Playwright across the apps (local only; see below)
pnpm test:e2e:prerender  # Playwright against the production builds' prerendered pages (after a build)
```

CI ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) runs everything above except the two end-to-end suites,
which run locally. `test:e2e` starts every app's dev server and drives a real browser, against the real wine corpus
where one is linked (see below) and the synthetic wines otherwise. `test:e2e:prerender` serves the seven production
builds as they are deployed (`scripts/serve-builds.mjs`, ports 24620–24625 and 24629) and checks their prerendered
pages. Before the first run, install the browser with `pnpm exec playwright install chromium` and stop any running dev
servers; the builds need it too.

### Deployment

Each site is a [Cloudflare Worker with static assets](https://developers.cloudflare.com/workers/static-assets/), and
each package that deploys carries a config naming its Worker and its custom domain: a `wrangler.jsonc`, or, for the
SvelteKit 3 app, a `cloudflare.config.ts`. A package is deployed if and only if it has one.

On every push to `main`, after the CI gates pass, the `deploy` job builds each of those packages for production and runs
`wrangler deploy` with it (`cf deploy --prebuilt` for the SvelteKit 3 app, whose adapter writes Cloudflare's Build
Output), one job per site, so one failure leaves the other sites deploying. Before uploading, it checks that none of the
local-only wine corpus is in the output, writes the corpus files the API Worker sites serve (and fails if one is
missing), and adds the bundled fonts' licenses. It builds with the repository variable `CARTO_BASEMAP_KEY` (the map's
basemap key, restricted in CARTO to the sites' domains) and fails before building if the variable is not set.

- Every page a single-page app serves is a file: its build writes one HTML shell per page, each with that page's title,
  description and canonical URL, and a `404.html`, from the page catalog the sitemap reads
  (`scripts/write-route-shells.mjs`), after checking the app's router against that catalog. So a known page answers 200,
  and any other path the app's not-found page with a 404. The four with a server-filtered route answer their same-origin
  `/api/*` with [`examples-server`'s Worker entry](./packages/examples-server/README.md), the deployed counterpart of
  the dev-server proxy.
- Every dataset page's HTML already shows its result count and first results. Each app's build ends by opening its own
  dataset routes in headless Chromium at a phone width and a desktop width and writing what they render into the pages
  (`scripts/prerender-routes.mjs`), then checks, with the app's code blocked, that the written page puts the count and
  the first result exactly where the app does. An inline script shows the snapshot for the viewport as a layer over the
  page, or none on an address with a query string, which names a state the snapshot does not hold. The app boots
  underneath it into the same place, and the layer goes once the count's webfont is in and the app shows the snapshot's
  count, or at the visitor's first input if that is sooner (`examples-shared`'s `prerender-core`). The page carries the
  styles the snapshot uses, and the Angular app adopts its copies of its component styles (`ng-app-id`) rather than
  adding them again as it boots: a style added after the webfonts arrive would redraw text the snapshot painted in a
  fallback face. It carries every stylesheet inline and links each file only disabled, as SvelteKit's pages do: a
  stylesheet linked from the head holds the first paint until it downloads, and the disabled link tells the app's code
  the file is already in, so it adds none as it boots. On the server-filtered routes, the Worker writes the count of an
  address's filter state into the page per request and leaves the results to the app.
- The documentation site serves the documentation at its root (`/`, `/rules/<id>`, `/algorithms/<id>`, `/playground`,
  `/api`), and answers every `/docs` address with a permanent redirect to the same path without the prefix, query string
  kept. The two React apps serve the same pages under their own `/docs`.
- Every page of the documentation site is rendered at build time: React renders it in Node
  (`examples-docs/src/prerender.tsx`, built with `vite build --ssr`) and the build writes the markup into the page's
  HTML, with the stylesheets the page uses linked from its head (`scripts/prerender-docs.mjs`). The browser adopts that
  markup (`hydrateRoot`) rather than drawing the page again, so nothing on it is redrawn. The step checks every page in
  headless Chromium: with the site's code blocked, the heading and main column sit where the running site puts them;
  with it running, React keeps every prerendered element, the loading screen never appears and the console stays clean.
  The pages are static files like any other, with no server rendering per request.
- Every server-filtered route boots by fetching its whole corpus once, from `…/corpus/<dataset>.json`, and that file is
  always a static asset: the account is on the Workers Free plan, which allows 10 ms of CPU per request, and serializing
  a corpus takes several times that. The four `/api` apps exclude `/api/corpus/*` from `run_worker_first` and the deploy
  job writes the files (`corpus:write` in `examples-server`); each SvelteKit app prerenders its two corpus routes at
  build time. In development the same paths are answered dynamically.
- Both SvelteKit apps build with `adapter-node` by default; `SVELTEKIT_ADAPTER=cloudflare` switches them to
  `adapter-cloudflare`, which is what the deploy job sets. The SvelteKit 2 app stays on version 7, the last one that
  takes SvelteKit 2; the SvelteKit 3 app uses version 10.
- Every cross-site link — the header's links to the landing site, each Compare button, and the comparison page's links
  into the apps — resolves to the production origins on a deployed host and to the dev servers on a loopback one, so a
  local production preview stays local.
- `www.filterenginez.com` redirects to the apex, and each page's `.html` and trailing-slash spellings
  (`/how-it-works.html`, `/compare/`, …) to its one canonical path.
- Every demo app answers `/about` with a permanent redirect to `https://filterenginez.com/how-it-works`, and `/compare`
  with one to `https://filterenginez.com/compare` that keeps the query string, and with it the filter state: the static
  apps from a `_redirects` file in their `public/` directory, the SvelteKit apps from a route.
- Every host serves a `robots.txt` naming the one sitemap, which the landing site generates for all of them, and an
  `llms.txt` (an index of its pages for language-model tools, per [llmstxt.org](https://llmstxt.org/)). Each host's
  `llms.txt` is generated from the same page lists as the sitemap (`packages/site/src/sitemap/llmsTxt.ts`) and committed
  in its `public/` (`static/` for the SvelteKit apps); `vitest run packages/site/src/sitemap/llmsTxt.test.ts --update`
  rewrites them after a page list changes.
- Every host answers `/.well-known/*` with a 404: the sites publish no agent or tool catalog, or anything else, there.
  The single-page apps send that path to a Worker first, which answers it with a plain-text 404 (`examples-server`'s
  `src/wellKnown.ts`); the documentation site and the Vue app run a Worker for that path alone. The landing site's
  assets and the SvelteKit apps' routers answer it with their 404 pages.

To try a deployed build locally, for a package with a `wrangler.jsonc`, build the package and run
`pnpm exec wrangler dev --config packages/<name>/wrangler.jsonc` from the repository root. For one of the four `/api`
apps, write its corpus files into the build first:
`pnpm --filter @filter-enginez/examples-server corpus:write packages/<name>/dist/api/corpus` (Angular's assets are in
`dist/browser`).

## Local-only data

Everything shipped from this project uses **synthetic** data: the wine demos generate 150,000 synthetic wines in a Web
Worker, and the server-backed wine pages serve the 10,000-wine default tier. The wine demos can also run on the real
Kaggle "Wine Reviews" dataset (about 130,000 records), but only on your machine:

```bash
cd ../filter-enginez
pnpm --filter @filter-enginez/mock-data regen:wine:real --accept-data-license

cd ../filter-enginez-examples
pnpm link:wine-corpus     # links the corpus into each app's static-asset directory
```

That dataset is licensed **CC BY-NC-SA 4.0** (attribution, non-commercial, share-alike) and its review text belongs to
WineEnthusiast. It is gitignored, never published, and every app's production build strips it, so anything deployed runs
on synthetic data. See [`NOTICE.md`](./NOTICE.md) for the full terms.

## Contributing and security

Issues are welcome. Pull requests are accepted from collaborators only; [`CONTRIBUTING.md`](./CONTRIBUTING.md) explains
the process and the coding standards. Report vulnerabilities privately as described in [`SECURITY.md`](./SECURITY.md).
Participation is covered by the [code of conduct](./CODE_OF_CONDUCT.md).

## License

[Apache License 2.0](./LICENSE.md). [`NOTICE.md`](./NOTICE.md) carries the third-party attributions, the SIL Open Font
License terms for the bundled fonts, the trademark terms for the Filter EngineZ name and marks, and the terms of the
optional wine dataset.

## Author

**Mike Lilli** — [@mlilli](mailto:mlilli@innov8ia.com)

---

_Filter EngineZ is the modernization of a legacy TypeScript + React + MobX filter engine I originally built for an
automotive online inventory search experience. The new engine is a generalized, framework-agnostic, isomorphic
reimagining of those patterns — inspired-by, not migrated-from._
