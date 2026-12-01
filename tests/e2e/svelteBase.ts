/**
 * Shared origins for the two SvelteKit apps' e2e specs — SvelteKit 2 and SvelteKit 3.
 *
 * @remarks
 * Playwright's single `baseURL` (see `playwright.config.ts`) points at the React RTK app on `:24611`,
 * so the Svelte specs (every `svelte-*.spec.ts`, plus the SvelteKit cases in the cross-vertical specs)
 * navigate with absolute URLs built from these origins. Each must match its app's `webServer.url` in the
 * Playwright config (and that app's `vite.config.ts` `strictPort`: 24612 for SvelteKit 2, 24619 for
 * SvelteKit 3).
 *
 * ### One suite, two apps
 *
 * `examples-sveltekit` and `examples-sveltekit3` serve the same routes from the same shared cores, and
 * differ only in the framework major underneath. So their specs are not copied: each `svelte-*.spec.ts`
 * loops over {@link SVELTEKIT_APPS} and runs every case once per app, with the app's label in the suite
 * title so a failure names the app it happened in.
 *
 * ### The SvelteKit 2 origin is declared first, on purpose
 *
 * `tests/tooling/devServerPorts.test.ts` reads every loopback origin literal out of this file, in
 * order, and holds the first to the `sveltekit` registry entry's `devOrigin` and the second to
 * `sveltekit3`'s. Reordering the two constants would swap them and fail that guard.
 *
 * @packageDocumentation
 */

import type { VerticalId } from './subtitles.js';

/** The SvelteKit 2 app's (`examples-sveltekit`) dev-server origin. */
const SVELTEKIT2_BASE_URL = 'http://127.0.0.1:24612';

/** The SvelteKit 3 app's (`examples-sveltekit3`) dev-server origin. */
const SVELTEKIT3_BASE_URL = 'http://127.0.0.1:24619';

/** One SvelteKit app the Svelte specs run against. */
export interface SvelteKitApp {
	/**
	 * The app's registry id.
	 *
	 * @remarks
	 * Narrowed from `VerticalId`, so a spec handing it to a shared suite (`describeWineVertical`,
	 * `describeBooksParity`, `hubCardLink`, …) can only name one of the two SvelteKit verticals.
	 */
	readonly id: Extract<VerticalId, 'sveltekit' | 'sveltekit3'>;
	/** Human label for suite titles — the registry's stack label, e.g. `'SvelteKit 2'`. */
	readonly label: string;
	/** The app's dev-server origin, no trailing slash. */
	readonly origin: string;
	/** The app's workspace package name, for a `pnpm --filter <name> dev` start command. */
	readonly packageName: string;
	/** Build an absolute URL into the app. */
	readonly url: (path: string) => string;
}

/** The two SvelteKit apps, in registry order: every Svelte spec runs once per entry. */
export const SVELTEKIT_APPS: readonly SvelteKitApp[] = [
	{
		id: 'sveltekit',
		label: 'SvelteKit 2',
		origin: SVELTEKIT2_BASE_URL,
		packageName: '@filter-enginez/examples-sveltekit',
		url: (path) => `${SVELTEKIT2_BASE_URL}${path}`,
	},
	{
		id: 'sveltekit3',
		label: 'SvelteKit 3',
		origin: SVELTEKIT3_BASE_URL,
		packageName: '@filter-enginez/examples-sveltekit3',
		url: (path) => `${SVELTEKIT3_BASE_URL}${path}`,
	},
];
