/**
 * The documentation site rendered at build time: each page's markup, for `scripts/prerender-docs.mjs` to
 * write into the page's shell.
 *
 * @remarks
 * Built for Node by the site's `build` script (`vite build --ssr`) into `node_modules/.prerender/`, where
 * nothing deploys it. It renders the same tree the browser mounts (`<App />` in `<StrictMode>`, see
 * `./main.tsx`), at one path with no browser, and waits for every lazy page to arrive
 * (`prerender`), so the markup is the page itself, never its loading screen. The browser then
 * adopts it (`hydrateRoot`), which holds only if its first render matches this one: the build step checks
 * that it does.
 *
 * @packageDocumentation
 */

import { StrictMode } from 'react';
import { prerender } from 'react-dom/static';

import { App } from './App.js';

/**
 * Render one page of the site.
 *
 * @param pathname - The page's path, e.g. `/rules/range`.
 * @returns The markup that goes inside `#root`.
 */
export async function renderDocsPage(pathname: string): Promise<string> {
	const { prelude } = await prerender(
		<StrictMode>
			<App location={pathname} />
		</StrictMode>,
	);

	return new Response(prelude).text();
}
