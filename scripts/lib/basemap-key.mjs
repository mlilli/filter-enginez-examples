/**
 * The CARTO basemap key the real-estate radius map's tiles are requested with, for each app's build.
 *
 * @remarks
 * CARTO serves its basemaps only to requests that carry a key, and answers any other with a placeholder
 * tile reading "API KEY REQUIRED". The key is CARTO's free basemap key, restricted in CARTO's settings to
 * the domains allowed to use it. It is not secret: it travels in every tile URL a visitor's browser
 * requests. It still stays out of the repository, so it can be rotated without a commit.
 *
 * Every app that draws the map defines the global `__CARTO_BASEMAP_KEY__` at build time from
 * {@link basemapKeyDefine}: the Vite apps in `define`, Angular through `../ng.mjs`. The shared map
 * controller (`examples-shared/src/real-estate/map/createRadiusMapController.ts`) adds it to the tile URL.
 *
 * The key is read from the environment (`CARTO_BASEMAP_KEY`, which CI sets from the repository variable
 * of that name), or, for a local build or dev server, from the repository's gitignored `.env.local`
 * (`CARTO_BASEMAP_KEY=…`). Without either, the build defines an empty key and the map's tiles show
 * CARTO's placeholder; the deploy job refuses to build without one.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root, where `.env.local` is. */
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** The environment variable, and the `.env.local` entry, that holds the key. */
export const BASEMAP_KEY_VARIABLE = 'CARTO_BASEMAP_KEY';

/** The global each app's build defines with the key. */
export const BASEMAP_KEY_GLOBAL = '__CARTO_BASEMAP_KEY__';

/**
 * The key, from the environment or the repository's `.env.local`.
 *
 * @param {Readonly<Record<string, string | undefined>>} [environment] - The environment; `process.env`.
 * @param {string} [root] - The repository root, where `.env.local` is.
 * @returns {string} The key, or `''` when neither holds one.
 * @throws {Error} When the key holds anything but letters, digits, `.`, `_` and `-`: it is written into a URL
 *   and into code.
 */
export function basemapKey(environment = process.env, root = REPO_ROOT) {
	let key = environment[BASEMAP_KEY_VARIABLE];

	if (key === undefined) {
		let local = '';

		try {
			local = readFileSync(join(root, '.env.local'), 'utf8');
		} catch {
			// No `.env.local`: an empty key.
		}
		key = new RegExp(`^\\s*${BASEMAP_KEY_VARIABLE}\\s*=\\s*(.*?)\\s*$`, 'mu').exec(local)?.[1]?.replace(/^(['"])(.*)\1$/u, '$2') ?? '';
	}
	if (!/^[\w.-]*$/u.test(key)) {
		throw new Error(`${BASEMAP_KEY_VARIABLE} holds characters a CARTO basemap key does not`);
	}

	return key;
}

/**
 * The build-time definition of {@link BASEMAP_KEY_GLOBAL}, for a bundler's `define`.
 *
 * @param {Readonly<Record<string, string | undefined>>} [environment] - The environment; `process.env`.
 * @param {string} [root] - The repository root, where `.env.local` is.
 * @returns {Record<string, string>} `{ __CARTO_BASEMAP_KEY__: '"<key>"' }`, the value a JSON string literal.
 */
export function basemapKeyDefine(environment = process.env, root = REPO_ROOT) {
	return { [BASEMAP_KEY_GLOBAL]: JSON.stringify(basemapKey(environment, root)) };
}
