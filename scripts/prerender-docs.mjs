#!/usr/bin/env node
/// <reference lib="dom" />
/* global document, Element, location, MutationObserver -- the functions handed to `page.evaluate` run in the page, not in Node */
/**
 * `prerender-docs` — write each documentation page, rendered at build time, into its HTML shell, so the
 * page paints before the site's code has run, and the browser adopts it rather than drawing it again.
 *
 *     node ../../scripts/prerender-docs.mjs dist node_modules/.prerender/prerender.js   # examples-docs
 *
 * @remarks
 * Every documentation page is a shell with an empty app root until the site's code has fetched the
 * layout and the page and rendered them. This step renders every page of the site in Node, with the
 * site's own build-time render (`examples-docs/src/prerender.tsx`, built by `vite build --ssr`, the
 * second argument), and writes the markup into the page's shell, with the stylesheets the page loads in
 * the browser (`writePrerenderedDocsShell` in `lib/prerender-shells.mjs`). The browser adopts that markup
 * (`hydrateRoot` in `examples-docs/src/main.tsx`). Only the not-found page, `404.html`, keeps its empty
 * root: it answers every unknown path, so no one path's render belongs in it.
 *
 * It learns the stylesheets, and where the page's heading and main column sit, by opening each page as
 * built, before writing anything, in headless Chromium at a phone's width and a laptop's, from a server
 * that serves the build the way its host does (`lib/serve-build.mjs`, its `/api` a page like any other).
 * Then it checks the written shells, from a fresh server on another port, so a shell that only works on
 * the port it was read from fails here rather than when deployed:
 *
 * - **In place.** With the site's scripts blocked, each page's heading and main column sit where the
 *   page as built put them, at both widths.
 * - **Adopted, not redrawn.** With the scripts running, React attaches to the prerendered elements: none
 *   is removed from the root, the docs loading screen never appears, the console reports no error (React
 *   reports a render that does not match the markup there), and the heading has not moved.
 *
 * Run after `write-route-shells.mjs` and `strip-local-corpus.mjs`, last in the build.
 * `tests/tooling/prerenderDocs.test.ts` checks that the documentation site's build ends with it.
 *
 * @packageDocumentation
 */

import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { isStylesheetLinked, writePrerenderedDocsShell } from './lib/prerender-shells.mjs';
import { loadRouteCatalog } from './lib/route-shells.mjs';
import { serveBuild } from './lib/serve-build.mjs';

/** How the script is called, for its error messages. */
const USAGE = 'usage: node prerender-docs.mjs <build-output-directory> <build-time-render-module>';

/** The two widths, either side of the docs' sidebar breakpoint: Lighthouse's phone, and a laptop. */
const WIDTHS = /** @type {const} */ ({
	desktop: { deviceScaleFactor: 1, hasTouch: false, isMobile: false, viewport: { height: 940, width: 1350 } },
	phone: { deviceScaleFactor: 1.75, hasTouch: true, isMobile: true, viewport: { height: 823, width: 412 } },
});

/** How long a page may take to boot in the build's browser. */
const BOOT_TIMEOUT_MS = 30_000;

/** How far, in CSS pixels, a prerendered element may sit from where the booted site puts it. */
const POSITION_TOLERANCE_PX = 1;

/** The docs loading screen's loader: what a visit shows while the docs code arrives. */
const LOADING_SCREEN = '[aria-label="Loading the documentation"]';

/**
 * Print a failure and exit.
 *
 * @param {string} message - What is wrong and how to fix it.
 * @returns {never} Never; the process exits.
 */
function fail(message) {
	console.error(`✗ prerender-docs: ${message}`);
	process.exit(1);
}

/**
 * A browser context at one of the two widths, with motion reduced (an entrance animation is never
 * caught mid-frame).
 *
 * @param {import('@playwright/test').Browser} browser - The browser.
 * @param {keyof typeof WIDTHS} width - Which width.
 * @param {boolean} isScriptBlocked - Block the site's scripts (the check that a shell is in place).
 * @returns {Promise<import('@playwright/test').BrowserContext>} The context.
 */
async function openContext(browser, width, isScriptBlocked) {
	const context = await browser.newContext({ ...WIDTHS[width], reducedMotion: 'reduce' });

	if (isScriptBlocked) {
		await context.route(/\.m?js(?:\?.*)?$/u, (route) => route.abort());
	}

	return context;
}

/**
 * Wait until a page has booted and stopped changing: the heading React rendered is in (not a
 * prerendered copy, which React has not touched), the loading screen is gone, the fonts have loaded, and
 * the root's markup is the same twice in a row.
 *
 * @param {import('@playwright/test').Page} page - The page.
 */
async function waitForBootedPage(page) {
	await page.waitForFunction(
		(loadingScreen) => {
			const heading = document.querySelector('#root main h1');

			// React keeps each element it renders under a key of its own on the element.
			return heading !== null && Object.keys(heading).some((key) => key.startsWith('__reactFiber$')) && document.querySelector(loadingScreen) === null;
		},
		LOADING_SCREEN,
		{ timeout: BOOT_TIMEOUT_MS },
	);
	await page.evaluate(async () => document.fonts.ready.then(() => undefined));
	await page.waitForLoadState('networkidle');

	let previous = '';

	for (let attempt = 0; attempt < 40; attempt += 1) {
		const current = await page.locator('#root').innerHTML();

		if (current === previous) {
			return;
		}
		previous = current;
		await page.waitForTimeout(250);
	}
	throw new Error('the page never stopped changing');
}

/**
 * Where the page's heading and main column sit, in viewport pixels: the heading's box, and the main
 * column's left edge, top and width (its height follows the page's length, which the check need not hold).
 *
 * @param {import('@playwright/test').Page} page - The page.
 * @returns {Promise<{ heading: number[], main: number[] }>} The two boxes.
 */
async function measure(page) {
	return page.evaluate(() => {
		const box = (/** @type {Element | null} */ element) => {
			if (element === null) {
				throw new Error('no main column or no heading on the page');
			}

			const rect = element.getBoundingClientRect();

			return [rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 10) / 10);
		};

		return { heading: box(document.querySelector('#root main h1')), main: box(document.querySelector('#root main')).slice(0, 3) };
	});
}

/**
 * Read the styles the booted page has: its inline styles and its stylesheets.
 *
 * @param {import('@playwright/test').Page} page - The booted page.
 * @returns {Promise<{ styles: string[], stylesheets: string[] }>} What was read.
 */
async function readStyles(page) {
	return page.evaluate(() => ({
		styles: [...document.head.querySelectorAll('style')].map((style) => style.textContent ?? ''),
		// As site paths: a bundler's loader writes absolute URLs, which here name the build server's port.
		stylesheets: [...document.querySelectorAll('link[rel="stylesheet"]')].map((link) => {
			const url = new URL(link.getAttribute('href') ?? '', document.baseURI);

			return url.origin === location.origin ? `${url.pathname}${url.search}` : url.href;
		}),
	}));
}

/**
 * Whether two boxes differ by more than the tolerance anywhere.
 *
 * @param {readonly number[]} got - The box shown.
 * @param {readonly number[]} want - The box expected.
 * @returns {boolean} `true` when they differ.
 */
function isOff(got, want) {
	return got.length !== want.length || got.some((value, index) => Math.abs(value - (want[index] ?? Number.NaN)) > POSITION_TOLERANCE_PX);
}

const [outputArgument, rendererArgument, ...extra] = process.argv.slice(2);

if (outputArgument === undefined || rendererArgument === undefined || extra.length > 0) {
	fail(USAGE);
}

const outputDirectory = resolve(outputArgument);
let server;
let browser;

try {
	const { hostPages } = await loadRouteCatalog();
	const paths = hostPages.hostPagePaths('docs');

	if (paths.length === 0) {
		fail('the page catalog lists no documentation page to prerender — is it readable?');
	}

	const { renderDocsPage } = /** @type {{ renderDocsPage: (pathname: string) => Promise<string> }} */ (
		await import(pathToFileURL(resolve(rendererArgument)).href)
	);

	server = await serveBuild([outputDirectory], { isApiServed: false });
	browser = await chromium.launch();

	/** @type {Map<string, Record<keyof typeof WIDTHS, Awaited<ReturnType<typeof measure>>>>} */
	const bootedPositions = new Map();

	for (const path of paths) {
		const file = join(outputDirectory, hostPages.shellFileName(path));
		const shell = readFileSync(file, 'utf8');
		const styles = new Set();
		const stylesheets = new Set();
		/** @type {Partial<Record<keyof typeof WIDTHS, Awaited<ReturnType<typeof measure>>>>} */
		const positions = {};

		for (const width of /** @type {(keyof typeof WIDTHS)[]} */ (Object.keys(WIDTHS))) {
			const context = await openContext(browser, width, false);
			const page = await context.newPage();
			const failedRequests = /** @type {string[]} */ ([]);

			page.on('response', (response) => {
				if (response.status() >= 400) {
					failedRequests.push(`${String(response.status())} ${new URL(response.url()).pathname}`);
				}
			});
			page.on('pageerror', (error) => {
				failedRequests.push(`page error: ${error.message}`);
			});
			await page.goto(`${server.origin}${path}`);
			try {
				await waitForBootedPage(page);
			} catch (error) {
				throw new Error(
					`${path} at the ${width} width never finished booting (${error instanceof Error ? error.message : String(error)})${
						failedRequests.length > 0 ? `; failed along the way: ${failedRequests.join(', ')}` : ''}`,
				);
			}
			positions[width] = await measure(page);

			const read = await readStyles(page);

			for (const css of read.styles) {
				if (!shell.includes(css)) {
					styles.add(css);
				}
			}
			for (const href of read.stylesheets) {
				if (!isStylesheetLinked(shell, href)) {
					stylesheets.add(href);
				}
			}
			await context.close();
		}

		writeFileSync(
			file,
			writePrerenderedDocsShell(shell, { missingStyles: [...styles], missingStylesheets: [...stylesheets], page: await renderDocsPage(path) }),
		);
		bootedPositions.set(path, /** @type {Record<keyof typeof WIDTHS, Awaited<ReturnType<typeof measure>>>} */ (positions));
	}

	await server.close();
	server = await serveBuild([outputDirectory], { isApiServed: false });

	const problems = [];

	for (const [path, booted] of bootedPositions) {
		for (const width of /** @type {(keyof typeof WIDTHS)[]} */ (Object.keys(WIDTHS))) {
			const expected = booted[width];

			// In place: the shell alone, the site's scripts blocked.
			const blocked = await openContext(browser, width, true);
			const still = await blocked.newPage();

			await still.goto(`${server.origin}${path}`);
			await still.evaluate(async () => document.fonts.ready.then(() => undefined));

			const shown = await measure(still);

			if (isOff(shown.heading, expected.heading) || isOff(shown.main, expected.main)) {
				problems.push(
					`${path} at the ${width} width is out of place: prerendered heading at [${shown.heading.join(', ')}], main column at [${shown.main.join(', ')}]; ` +
						`booted at [${expected.heading.join(', ')}] and [${expected.main.join(', ')}]`,
				);
			}
			await blocked.close();

			// Adopted: the scripts running, watched from the first byte for an element leaving the root, the
			// loading screen, and an error in the console.
			const live = await openContext(browser, width, false);
			const page = await live.newPage();
			const errors = /** @type {string[]} */ ([]);

			page.on('console', (message) => {
				if (message.type() === 'error') {
					errors.push(message.text());
				}
			});
			page.on('pageerror', (error) => {
				errors.push(error.message);
			});
			await page.addInitScript((loadingScreen) => {
				const seen = /** @type {{ __docsTakeover?: { isLoadingScreenSeen: boolean, removed: number } }} */ (/** @type {unknown} */ (globalThis));

				seen.__docsTakeover = { isLoadingScreenSeen: false, removed: 0 };
				new MutationObserver((records) => {
					const takeover = seen.__docsTakeover ?? { isLoadingScreenSeen: false, removed: 0 };

					for (const record of records) {
						if (record.target instanceof Element && record.target.closest('#root') !== null) {
							takeover.removed += [...record.removedNodes].filter((node) => node instanceof Element).length;
						}
					}
					if (document.querySelector(loadingScreen) !== null) {
						takeover.isLoadingScreenSeen = true;
					}
				}).observe(document, { childList: true, subtree: true });
			}, LOADING_SCREEN);
			await page.goto(`${server.origin}${path}`);
			await waitForBootedPage(page);

			const takeover = await page.evaluate(
				() =>
					/** @type {{ __docsTakeover?: { isLoadingScreenSeen: boolean, removed: number } }} */ (/** @type {unknown} */ (globalThis)).__docsTakeover ?? {
						isLoadingScreenSeen: true,
						removed: -1,
					},
			);
			const mounted = await measure(page);

			if (takeover.removed !== 0) {
				problems.push(`${path} at the ${width} width: React replaced ${String(takeover.removed)} prerendered element(s) instead of adopting them`);
			}
			if (takeover.isLoadingScreenSeen) {
				problems.push(`${path} at the ${width} width showed the docs loading screen over the prerendered page`);
			}
			if (errors.length > 0) {
				problems.push(`${path} at the ${width} width logged: ${errors.join(' | ')}`);
			}
			if (isOff(mounted.heading, expected.heading)) {
				problems.push(`${path} at the ${width} width moved its heading on mounting: [${mounted.heading.join(', ')}], booted at [${expected.heading.join(', ')}]`);
			}
			await live.close();
		}
	}
	if (problems.length > 0) {
		fail(`the prerendered pages would not be adopted as they are:\n  ${problems.join('\n  ')}`);
	}
	console.log(`→ prerender-docs: ${String(paths.length)} pages prerendered, each checked in place and adopted at phone and desktop widths`);
} catch (error) {
	fail(error instanceof Error ? error.message : String(error));
} finally {
	await browser?.close();
	await server?.close();
}
