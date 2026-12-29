/**
 * Cloudflare Workers deployment of the SvelteKit 3 demo, served at https://svelte3.filterenginez.com.
 *
 * @remarks
 * The `deploy` job in `.github/workflows/ci.yml` builds this package with `SVELTEKIT_ADAPTER=cloudflare`
 * and runs `cf deploy --prebuilt` in this directory on every push to `main` that passes the gates. See
 * "Deployment" in the repository README.
 *
 * `@sveltejs/adapter-cloudflare` 10 reads its settings from this file and writes the deployment to
 * `.cloudflare/output/v1/workers/default/`: the static assets to `assets/` (which the deploy job checks
 * for the local-only wine corpus and adds the font licenses to), the Worker to `bundle/`, and these
 * settings to `worker.config.json`. It sets the Worker's entry itself, so this file has no `entrypoint`.
 *
 * @packageDocumentation
 */
import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
	worker: {
		compatibilityDate: '2026-10-01',
		// SvelteKit's and Svelte's server runtimes import `node:async_hooks` for `AsyncLocalStorage`.
		compatibilityFlags: ['nodejs_compat'],
		// The custom domain is the only public address: no *.workers.dev URL, no per-version preview URLs.
		domains: ['svelte3.filterenginez.com'],
		env: {
			// A request for a static file is answered before the Worker runs: the client bundle, and the
			// corpus files prerendered at build time (`/books-server/corpus/books.json`,
			// `/wine-server/corpus/wine.json`), which the Workers Free plan's 10 ms CPU limit per request
			// could not afford to serialize on demand. The Worker serves every other route (server
			// rendering, the `/books-server/query` and `/wine-server/query` endpoints), reaching the files
			// through this binding.
			ASSETS: bindings.assets(),
		},
		name: 'filter-enginez-sveltekit3',
		previewUrls: false,
		workersDev: false,
	},
});
