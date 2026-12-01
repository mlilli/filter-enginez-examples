/**
 * End-to-end tests for the two SvelteKit wine apps (SvelteKit 2 and SvelteKit 3) — the worker-backed
 * filter flow.
 *
 * @remarks
 * **The cases live in `./wineFlow.ts`**, shared by all the verticals, and run here once per SvelteKit
 * app in `SVELTEKIT_APPS` (`./svelteBase.ts`).
 *
 * What is specific to these verticals:
 *
 *   - **Absolute URLs.** Playwright's `baseURL` is the React app, so the suite navigates via each
 *     app's `url(...)`.
 *   - **The registry ids are `sveltekit` and `sveltekit3`, not `svelte`** — the packages, this file
 *     and the URL helpers all say `svelte`, and the header subtitles say `SvelteKit 2` / `SvelteKit 3`.
 *     Passing the wrong one would not fail loudly: the boot wait would simply never match and every
 *     case would time out claiming the app never booted. `WineVerticalSpec['id']` is typed as
 *     `VerticalId` so it cannot compile.
 *
 * The chip-flicker case matters here as much as anywhere: these panels use the same writable-derived
 * pattern the case is about.
 *
 * @packageDocumentation
 */

import { SVELTEKIT_APPS } from './svelteBase.js';
import { describeWineVertical } from './wineFlow.js';

for (const { id, label, url } of SVELTEKIT_APPS) {
	describeWineVertical({ id, label, url });
}
