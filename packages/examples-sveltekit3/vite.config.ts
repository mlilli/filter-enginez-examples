/**
 * Vite configuration for `@filter-enginez/examples-sveltekit3`, and with it the SvelteKit 3
 * configuration, which SvelteKit 3 takes as `sveltekit()` plugin options rather than from
 * `svelte.config.js`.
 *
 * @remarks
 * The `sveltekit()` plugin wires routing, SSR, and the Svelte compiler. Workspace `@filter-enginez/*`
 * packages resolve via pnpm symlinks (their `.ts`/`.svelte` sources compile through Vite directly).
 *
 * The `/books-server` and `/wine-server` routes run the isomorphic core in the SvelteKit server (SSR
 * filtering + `+server.ts` endpoints), so the app needs a server adapter rather than a static one.
 * `vitePreprocess` handles TS in `.svelte` `<script lang="ts">` blocks.
 *
 * ### Two adapters, chosen by `SVELTEKIT_ADAPTER`
 *
 * - **`node`** (the default) — `adapter-node`, for `pnpm build` on a development machine, the
 *   prerender end-to-end suite (`scripts/serve-builds.mjs`) and anyone running the app as a Node
 *   server. Output: `.svelte-kit/node/`.
 * - **`cloudflare`** — `adapter-cloudflare`, for the deployed site at `svelte3.filterenginez.com`. It
 *   reads `wrangler.jsonc` (next to this file) for the Worker's settings and writes the static assets
 *   to `.svelte-kit/cloudflare/client/`, the Worker to `.svelte-kit/cloudflare/worker/` with a
 *   deployable copy of the config beside it, and `.wrangler/deploy/config.json`, which points
 *   Wrangler at that copy. Set only by the deploy job in `.github/workflows/ci.yml`, whose
 *   `wrangler deploy` runs in this directory without `--config`, so Wrangler follows the pointer.
 *
 * `adapter-cloudflare` 9 always writes under SvelteKit's output directory, `.svelte-kit/`, and has no
 * option to write anywhere else, so `adapter-node` writes there too. The `build` script's final
 * `strip-local-corpus .svelte-kit` step then covers either output with the same argument. Each adapter is imported only when selected: `adapter-cloudflare`
 * loads `wrangler` at import time, which a Node build has no reason to pay for. An unknown value is an
 * error rather than a silent fallback, so a typo in the deploy job cannot ship a Node build to a
 * Worker.
 *
 * ### Every page carries its stylesheets
 *
 * An `inlineStyleThreshold` of infinity has SvelteKit write the CSS each page needs into the page, in a
 * `<style>` where the `<link rel="stylesheet">` would be, instead of linking it: a browser renders
 * nothing until a linked stylesheet arrives, so every first visit would wait a round trip for it. The
 * prerendered hub and every server-rendered page draw their markup before any script runs, so the CSS
 * has to be there for the first paint, and in the page is the only place that costs no round trip.
 * SvelteKit rewrites each `url()` to resolve from the page, and keeps the link, `disabled`, so the
 * client router knows the stylesheet is already applied and never fetches it. The CSS is the same, in
 * the same order, so every page renders as before. `scripts/check-startup-budget.mjs` fails the build
 * if the hub links a stylesheet that holds up its first render.
 *
 * ### The local-only wine corpus never reaches either adapter
 *
 * On a machine where `pnpm link:wine-corpus` has run, `static/` holds two ~116 MB corpus files, and
 * Vite copies them into the client output. Both adapters copy that directory again — `adapter-node`
 * then gzip + brotli-compresses the JSON one, which takes minutes, only for the build script's final
 * `strip-local-corpus` step to delete all of it. Stripping the client directory first keeps the corpus
 * out of every later step; the final strip stays as the guarantee
 * `tests/tooling/buildsStripLocalCorpus.test.ts` checks.
 */
import type { Adapter, Builder } from '@sveltejs/kit';

import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

import { basemapKeyDefine } from '../../scripts/lib/basemap-key.mjs';
import { stripLocalCorpus } from '../../scripts/lib/local-corpus.mjs';

/** The step every app's build ends with: it writes each dataset route's booted page into its HTML. */
const PRERENDER_STEP = fileURLToPath(new URL('../../scripts/prerender-routes.mjs', import.meta.url));

/** The adapter targets, and what each one is doing while the build waits on it. */
const ADAPTER_ACTIVITIES: Readonly<Record<string, string>> = {
	cloudflare: 'Writing the Cloudflare Worker and copying its static assets…',
	node: 'Writing the Node server and precompressing client assets (gzip + brotli)…',
};

const adapterTarget = process.env.SVELTEKIT_ADAPTER ?? 'node';

/**
 * Import and configure the selected adapter.
 *
 * @param target - `node` or `cloudflare`.
 * @returns The configured adapter.
 */
async function loadAdapter(target: string): Promise<Adapter> {
	switch (target) {
		case 'cloudflare': {
			const { default: cloudflareAdapter } = await import('@sveltejs/adapter-cloudflare');

			return cloudflareAdapter({ config: 'wrangler.jsonc' });
		}
		case 'node': {
			const { default: nodeAdapter } = await import('@sveltejs/adapter-node');

			return nodeAdapter({ out: '.svelte-kit/node' });
		}
		default:
			throw new Error(`SVELTEKIT_ADAPTER must be "node" or "cloudflare"; got "${target}".`);
	}
}

/**
 * Wrap an adapter so the local-only wine corpus is removed from the client output before the adapter
 * copies it anywhere, and each dataset route's prerendered page carries its booted snapshot.
 *
 * @remarks
 * The snapshot step (`scripts/prerender-routes.mjs`, the same one the other five apps' builds end with)
 * serves the client output and the prerendered pages together, as the deployed Worker does, opens each
 * dataset route the app renders in the browser (`/books`, `/real-estate`, `/wine`; the server-backed
 * routes render on the server) and writes what it shows into the page. After the corpus strip, so the
 * snapshot shows the corpus the site deploys; before the adapter, which copies the pages.
 *
 * @param adapter - The adapter to wrap.
 * @param activity - What the adapter is doing, for the build log.
 * @returns The same adapter, corpus-free.
 */
function withoutLocalCorpus(adapter: Adapter, activity: string): Adapter {
	return {
		...adapter,
		async adapt(builder: Builder) {
			const removed = stripLocalCorpus(builder.getClientDirectory());

			if (removed.length > 0) {
				builder.log(`Left out ${removed.length} local-only wine corpus file(s) before adapting`);
			}

			const pages = join(builder.config.outDir, 'output', 'prerendered', 'pages');
			const prerendered = spawnSync(
				process.execPath,
				[PRERENDER_STEP, builder.getClientDirectory(), '--host', 'sveltekit3', '--pages', pages],
				{ stdio: 'inherit' },
			);

			if (prerendered.status !== 0) {
				throw new Error('prerender-routes failed; its message is above.');
			}

			builder.log(activity);
			const startedAt = performance.now();

			await adapter.adapt(builder);
			builder.log(`Adapter finished in ${((performance.now() - startedAt) / 1000).toFixed(1)}s`);
		},
	};
}

/** @type {import('@sveltejs/kit').Config} */

export default defineConfig({
	// The CARTO basemap key the real-estate map's tiles are requested with (scripts/lib/basemap-key.mjs).
	define: basemapKeyDefine(),
	// Leaflet is pre-bundled deliberately. It arrives through a DYNAMIC import (the geo section is
	// loaded on demand), so without this Vite discovers it mid-session, re-optimizes, and forces a full
	// page reload — which presents as "the map crashed the first time and worked after". The workspace
	// `@filter-enginez/examples-*` packages must stay out of this list, or Vite snapshots their source
	// once and serves it stale; engine packages are installed tarballs, so pre-bundling one is safe.
	//
	// The wine worker's packages — its corpus generator, and the bounds helpers it derives the panel
	// facets with — are pre-bundled for the same reason. The worker is a separate module graph
	// (`?worker`), so the scan at server start never sees its imports: the first visit to /wine
	// discovers them, re-optimizes, and reloads EVERY open page of this app mid-session.
	// tests/tooling/wineWorkerPrebundle.test.ts keeps this list in step with the worker's imports.
	optimizeDeps: {
		include: ['leaflet', '@filter-enginez/mock-data/wine/generator', '@filter-enginez/react-ui/bounds'],
	},
	plugins: [
		// SvelteKit 3 takes the project configuration here, where SvelteKit 2 read svelte.config.js.
		sveltekit({
			adapter: withoutLocalCorpus(
				await loadAdapter(adapterTarget),
				ADAPTER_ACTIVITIES[adapterTarget] ?? adapterTarget,
			),
			// Every page carries the CSS it needs instead of linking it (see the remarks above).
			inlineStyleThreshold: Number.POSITIVE_INFINITY,
			preprocess: vitePreprocess(),
		}),
	],
	server: {
		fs: {
			// The workspace `@filter-enginez/*` packages (and brand's `.woff2` fonts referenced by
			// `tokens.css`) live above the app dir; allow the workspace root so SSR + the dev server can
			// read + serve them.
			allow: ['../..'],
		},
		// A dedicated port so it runs alongside every other vertical. Canonical port map lives in
		// `playwright.config.ts`; the SvelteKit 2 app is 24612.
		host: '127.0.0.1',
		port: 24619,
		strictPort: true,
	},
	ssr: {
		/**
		 * SvelteKit renders server-side, so it imports the workspace packages during SSR. Left external,
		 * Node's ESM loader resolves their SOURCE `.js`-extension imports (the nodenext convention —
		 * `import './rules/index.js'` where the file is `index.ts`) against the filesystem and fails
		 * ("Cannot find module .../rules/index.js"). Forcing `noExternal` makes Vite TRANSFORM them
		 * through its resolver instead (which maps `.js` → `.ts` for source packages), the same way the
		 * client build already does.
		 *
		 * `lz-string` (a transitive dep of `url-state-router`'s compact serializer) is a CommonJS module;
		 * left external, Node's ESM loader can't pull its NAMED exports during SSR
		 * (`decompressFromEncodedURIComponent`). `noExternal` makes Vite transform it + synthesize the
		 * named-export interop.
		 */
		/**
		 * `roaring-wasm` must stay EXTERNAL, so it is named here rather than left to the default.
		 *
		 * @remarks
		 * It is a CommonJS package whose Node entry calls `require('fs')` and `require('path')` at
		 * module scope. `noExternal` on `@filter-enginez/*` pulls `core` into the SSR bundle, and
		 * `core` loads this with an `import()` inside `initializeBitmapAcceleration()`. The default
		 * leaves that import external only because this package declares `roaring-wasm` itself; a
		 * `noExternal` entry that matched it would bundle it, CJS-shimmed by the bundler.
		 *
		 * **The shim rolldown emits for it is self-recursive**, which is a production-build-only
		 * infinite loop rather than a warning (the dev server never bundles it):
		 *
		 * ```js
		 * var __require = ((x) => "u" > typeof __require ? __require : new Proxy(x, {
		 *   get(a, b) { return ("u" > typeof __require ? __require : a)[b]; }
		 * }))(function (x) { … });
		 * ```
		 *
		 * Once `__require` IS the proxy, `typeof __require` is `'function'`, the guard passes, and the
		 * trap reads `__require[b]` — itself. The target's own `__require.apply(...)` is a property
		 * GET, so calling it recurses too. Loading the bundled copy fails with `RangeError: Maximum
		 * call stack size exceeded` and a stack of nothing but `Object.get`; since that happens inside
		 * `initializeBitmapAcceleration()`, `datasetFilterService` logs it once and every query runs
		 * without bitmaps, so nothing but the server log shows it.
		 *
		 * Externalizing hands it back to Node, which loads CommonJS natively and needs no shim. The
		 * WASM binary is `readFileSync`'d from disk at runtime, which only works when the package is
		 * on disk rather than inlined — so external is also the semantically correct answer, not just
		 * the one that stops the crash.
		 */
		external: ['roaring-wasm'],
		noExternal: [/^@filter-enginez\//u, 'lz-string'],
	},
	/**
	 * Worker chunk configuration — required by `/wine`.
	 *
	 * @remarks
	 * `wine.worker.ts` reaches `@filter-enginez/mock-data/wine`, whose `data.ts` opens with a
	 * TOP-LEVEL AWAIT. Vite defaults workers to the `iife` output format, which cannot express that,
	 * so without `format: 'es'` `vite build` — this package's `build` script, which `pnpm build` runs
	 * through turbo — fails with `[UNSUPPORTED_FEATURE] Top-level await is currently not supported
	 * with the 'iife' output format`.
	 *
	 * **The dev server does not reproduce it.** Vite serves workers as ES modules in dev, so `/wine`
	 * works there either way; only the production build needs this block.
	 *
	 * Every Vite app that serves `/wine` carries the same block, and
	 * `tests/tooling/wineWorkerFormat.test.ts` pins all of them.
	 */
	worker: {
		format: 'es',
	},
});
