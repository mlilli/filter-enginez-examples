/**
 * Every dataset route of every app is prerendered, the same way, and every app hands the snapshot over
 * the same way.
 *
 * @remarks
 * `scripts/prerender-routes.mjs` writes each dataset route's booted page into its HTML shell, and
 * `examples-shared`'s `prerender-core` decides when a visit shows it. What no type checker sees, and what
 * this suite holds:
 *
 * - **Which routes.** Every route in the verticals registry (bar the documentation) is either a
 *   client-booted dataset route or a server-backed one, so a new dataset route cannot miss its snapshot by
 *   being in neither list.
 * - **Every build runs the step, last.** After the shells exist and after the local-only corpus is
 *   stripped (a snapshot of a corpus the site does not deploy would show the wrong count), for the five
 *   Vite and Angular apps in `package.json`, for both SvelteKit apps inside their adapter wrappers. And each app's
 *   HTML holds the root the step writes in front of.
 * - **Where a snapshot's links lead** (`withProductionOrigins`): to the deployed sites, not to the
 *   development servers the build's own browser is shown.
 * - **How a shell is written** (`writePrerenderedShell`), on fixtures.
 * - **The hand-over, in all seven apps.** The boot screens check for the snapshot, the dataset views release
 *   it (it stays a moment, out of the way: `prerender-core` says why) and the failure screens dismiss it. A table rather than a derivation: each framework names these places
 *   differently, and the table is the parity contract, read in one place.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
	APP_ROOTS,
	loadPrerenderModule,
	loadSiteOrigins,
	loadVerticalRoutes,
	prerenderedRoutes,
	withProductionOrigins,
	writePrerenderedShell,
} from '../../scripts/lib/prerender-shells.mjs';
import { REPO_ROOT, walkRepoFiles } from './support/repoFiles.js';

const prerender = await loadPrerenderModule();
const VERTICALS = await loadVerticalRoutes();
const SITE_ORIGINS = await loadSiteOrigins();

/** The documentation route, the one registry route that boots no dataset. */
const DOCS_ROUTE = '/docs';

/** The step the build ends with, and the step that must come before it. */
const PRERENDER_STEP = 'node ../../scripts/prerender-routes.mjs';
const STRIP_STEP = 'node ../../scripts/strip-local-corpus.mjs';

/** Each Vite or Angular app's build output, the directory the step reads. */
const BUILD_OUTPUT: Readonly<Record<Exclude<keyof typeof APP_ROOTS, 'sveltekit' | 'sveltekit3'>, string>> = {
	angular: 'dist/browser',
	'react-plain': 'dist',
	'react-rtk': 'dist',
	vanilla: 'dist',
	vue: 'dist',
};

/** Each app's HTML template: where its root element is written. */
const HTML_TEMPLATE: Readonly<Record<keyof typeof APP_ROOTS, string>> = {
	angular: 'packages/examples-angular/src/index.html',
	'react-plain': 'packages/examples-react-plain/index.html',
	'react-rtk': 'packages/examples-react-rtk/index.html',
	sveltekit: 'packages/examples-sveltekit/src/app.html',
	sveltekit3: 'packages/examples-sveltekit3/src/app.html',
	vanilla: 'packages/examples-vanilla/index.html',
	vue: 'packages/examples-vue/index.html',
};

/**
 * The hand-over, per app: each file and the call it must make. `hasPrerender` (or vanilla's
 * `appendBootScreen`) is a boot screen standing aside for the snapshot; a release is the dataset view taking
 * over; a dismissal is a failure screen replacing the page.
 */
const HAND_OVER: Readonly<Record<keyof typeof APP_ROOTS, readonly { readonly call: string; readonly file: string }[]>> = {
	angular: [
		{ call: 'hasPrerender', file: 'src/app/app.component.ts' },
		{ call: 'hasPrerender', file: 'src/app/pages/wine-page.component.ts' },
		{ call: 'releasePrerenderOnFirstRender', file: 'src/app/pages/books-page.component.ts' },
		{ call: 'releasePrerenderOnFirstRender', file: 'src/app/pages/books-server-page.component.ts' },
		{ call: 'releasePrerenderOnFirstRender', file: 'src/app/pages/real-estate-page.component.ts' },
		{ call: 'releasePrerenderOnFirstRender', file: 'src/app/wine/wine-view.component.ts' },
		{ call: 'dismissPrerenderOnFirstRender', file: 'src/app/pages/books-server-page.component.ts' },
		{ call: 'dismissPrerenderOnFirstRender', file: 'src/app/shell/boot-failure.component.ts' },
		{ call: 'dismissPrerenderOnFirstRender', file: 'src/app/shell/page-error.component.ts' },
	],
	'react-plain': [
		{ call: 'hasPrerender', file: 'src/routes/DatasetRoute.tsx' },
		{ call: 'useDismissPrerender', file: 'src/routes/DatasetRoute.tsx' },
		{ call: 'useReleasePrerender', file: 'src/routes/DatasetView.tsx' },
		{ call: 'hasPrerender', file: 'src/books/ServerConnecting.tsx' },
		{ call: 'useReleasePrerender', file: 'src/books/BooksServerRoute.tsx' },
		{ call: 'useDismissPrerender', file: 'src/books/BooksServerRoute.tsx' },
	],
	'react-rtk': [
		{ call: 'hasPrerender', file: 'src/routes/DatasetRoute.tsx' },
		{ call: 'useDismissPrerender', file: 'src/routes/DatasetRoute.tsx' },
		{ call: 'useReleasePrerender', file: 'src/routes/DatasetView.tsx' },
		{ call: 'hasPrerender', file: 'src/books-server/ServerConnecting.tsx' },
		{ call: 'useReleasePrerender', file: 'src/books-server/BooksServerRoute.tsx' },
		{ call: 'useDismissPrerender', file: 'src/books-server/BooksServerRoute.tsx' },
	],
	sveltekit: [
		{ call: 'hasPrerender', file: 'src/routes/books/+page.svelte' },
		{ call: 'hasPrerender', file: 'src/routes/real-estate/+page.svelte' },
		{ call: 'hasPrerender', file: 'src/routes/wine/+page.svelte' },
		{ call: 'onMount(releasePrerender', file: 'src/lib/books/BooksView.svelte' },
		{ call: 'onMount(releasePrerender', file: 'src/lib/real-estate/RealEstateView.svelte' },
		{ call: 'onMount(releasePrerender', file: 'src/lib/wine/WineView.svelte' },
		{ call: 'onMount(dismissPrerender', file: 'src/lib/shell/BootFailureScreen.svelte' },
	],
	sveltekit3: [
		{ call: 'hasPrerender', file: 'src/routes/books/+page.svelte' },
		{ call: 'hasPrerender', file: 'src/routes/real-estate/+page.svelte' },
		{ call: 'hasPrerender', file: 'src/routes/wine/+page.svelte' },
		{ call: 'onMount(releasePrerender', file: 'src/lib/books/BooksView.svelte' },
		{ call: 'onMount(releasePrerender', file: 'src/lib/real-estate/RealEstateView.svelte' },
		{ call: 'onMount(releasePrerender', file: 'src/lib/wine/WineView.svelte' },
		{ call: 'onMount(dismissPrerender', file: 'src/lib/shell/BootFailureScreen.svelte' },
	],
	vanilla: [
		{ call: 'appendBootScreen', file: 'src/pages/booksPage.ts' },
		{ call: 'appendBootScreen', file: 'src/pages/booksRawPage.ts' },
		{ call: 'appendBootScreen', file: 'src/pages/realEstatePage.ts' },
		{ call: 'appendBootScreen', file: 'src/pages/winePage.ts' },
		{ call: 'appendBootScreen', file: 'src/pages/wineServerPage.ts' },
		{ call: 'releasePrerender', file: 'src/pages/booksPage.ts' },
		{ call: 'releasePrerender', file: 'src/pages/booksRawPage.ts' },
		{ call: 'releasePrerender', file: 'src/pages/realEstatePage.ts' },
		{ call: 'releasePrerender', file: 'src/pages/winePageShell.ts' },
		{ call: 'dismissPrerender', file: 'src/pages/booksPage.ts' },
		{ call: 'dismissPrerender', file: 'src/pages/booksRawPage.ts' },
		{ call: 'dismissPrerender', file: 'src/pages/realEstatePage.ts' },
		{ call: 'dismissPrerender', file: 'src/pages/winePage.ts' },
		{ call: 'dismissPrerender', file: 'src/pages/wineServerPage.ts' },
		{ call: 'dismissPrerender', file: 'src/router.ts' },
	],
	vue: [
		{ call: 'hasPrerender', file: 'src/pages/BooksPage.vue' },
		{ call: 'hasPrerender', file: 'src/pages/RealEstatePage.vue' },
		{ call: 'hasPrerender', file: 'src/pages/WinePage.vue' },
		{ call: 'onMounted(releasePrerender', file: 'src/books/BooksView.vue' },
		{ call: 'onMounted(releasePrerender', file: 'src/real-estate/RealEstateView.vue' },
		{ call: 'onMounted(releasePrerender', file: 'src/wine/WineView.vue' },
		{ call: 'onMounted(dismissPrerender', file: 'src/shell/BootFailureScreen.vue' },
		{ call: 'onMounted(dismissPrerender', file: 'src/shell/PageErrorScreen.vue' },
	],
};

/**
 * A file's text with its comments removed, so a call named only in prose does not count.
 *
 * @param path - Repo-relative.
 * @returns The code.
 */
function codeOf(path: string): string {
	return readFileSync(join(REPO_ROOT, path), 'utf8')
		.replaceAll(/\/\*[\s\S]*?\*\//gu, '')
		.replaceAll(/(^|[^:'"`])\/\/[^\n]*/gu, '$1')
		.replaceAll(/<!--[\s\S]*?-->/gu, '');
}

describe('which routes are prerendered', () => {
	it('reads the registry: seven apps, each serving dataset routes', () => {
		expect(VERTICALS.map(({ id }) => id).sort()).toEqual(Object.keys(APP_ROOTS).sort());
	});

	it.each(VERTICALS.map((entry) => [entry.id, entry] as const))('%s: every dataset route is client-booted or server-backed', (_id, entry) => {
		const datasetRoutes = entry.routes.filter((path) => path !== DOCS_ROUTE);
		const unknown = datasetRoutes.filter(
			(path) => !prerender.CLIENT_DATASET_ROUTE_PATHS.includes(path) && !prerender.SERVER_DATASET_ROUTE_PATHS.includes(path),
		);

		expect(datasetRoutes.length).toBeGreaterThan(0);
		expect(unknown, 'add each to CLIENT_DATASET_ROUTE_PATHS or SERVER_DATASET_ROUTE_PATHS in examples-shared/src/prerender/index.ts').toEqual([]);
	});

	it('prerenders a host’s server-backed routes, except where SvelteKit renders them on the server', () => {
		const routes = ['/books', '/books-server', '/wine-server', '/docs'];

		expect(prerenderedRoutes('react-rtk', routes, prerender)).toEqual(['/books', '/books-server', '/wine-server']);
		expect(prerenderedRoutes('sveltekit', routes, prerender)).toEqual(['/books']);
		expect(prerenderedRoutes('sveltekit3', routes, prerender)).toEqual(['/books']);
	});
});

describe('every app’s build prerenders, last', () => {
	it.each(Object.entries(BUILD_OUTPUT))('%s: its build ends with the step, after the corpus strip', (host, output) => {
		const manifest = JSON.parse(readFileSync(join(REPO_ROOT, `packages/examples-${host}/package.json`), 'utf8')) as { scripts: { build: string } };
		const steps = manifest.scripts.build.split(' && ');

		expect(steps.at(-1)).toBe(`${PRERENDER_STEP} ${output} --host ${host}`);
		expect(steps.at(-2)?.startsWith(STRIP_STEP), 'strip the local-only corpus first: the snapshot must show the corpus the site deploys').toBe(true);
	});

	// SvelteKit 2 wraps its adapter in `svelte.config.js`; SvelteKit 3 takes its configuration, adapter
	// included, in `vite.config.ts`.
	it.each([
		['sveltekit', 'packages/examples-sveltekit/svelte.config.js'],
		['sveltekit3', 'packages/examples-sveltekit3/vite.config.ts'],
	])('%s: its adapter wrapper runs the step over the prerendered pages before adapting', (host, file) => {
		const config = codeOf(file);

		expect(config).toContain('prerender-routes.mjs');
		expect(config).toMatch(new RegExp(String.raw`\[PRERENDER_STEP, builder\.getClientDirectory\(\), '--host', '${host}', '--pages', pages\]`, 'u'));
		expect(config.indexOf('stripLocalCorpus(builder')).toBeGreaterThan(0);
		expect(config.indexOf('[PRERENDER_STEP,')).toBeGreaterThan(config.indexOf('stripLocalCorpus(builder'));
		expect(config.indexOf('await adapter.adapt(builder)')).toBeGreaterThan(config.indexOf('[PRERENDER_STEP,'));
	});

	it.each(Object.entries(HTML_TEMPLATE))('%s: its HTML holds the root the step writes in front of, once', (host, template) => {
		const html = readFileSync(join(REPO_ROOT, template), 'utf8');
		const { tag } = APP_ROOTS[host as keyof typeof APP_ROOTS];

		expect(html.split(tag)).toHaveLength(2);
	});

	it.each(Object.entries(APP_ROOTS))('%s: the style that keeps the live page transparent under the snapshot reaches it', (_host, root) => {
		// No opacity reaches a `display: contents` root (SvelteKit's), so its children take it; a page left
		// visible under the layer paints its own count while the snapshot's is still waiting on the webfont.
		expect(root.sibling.endsWith(' > *')).toBe(root.tag.includes('display: contents'));
	});
});

describe('withProductionOrigins', () => {
	it('knows the landing site and every app', () => {
		expect(SITE_ORIGINS).toHaveLength(VERTICALS.length + 1);
		for (const { devOrigin, productionOrigin } of SITE_ORIGINS) {
			expect(devOrigin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/u);
			expect(productionOrigin).toMatch(/^https:\/\/(?:[\da-z-]+\.)?filterenginez\.com$/u);
		}
	});

	it.each(SITE_ORIGINS)('writes a link to $devOrigin as one to $productionOrigin, its path and query kept', ({ devOrigin, productionOrigin }) => {
		expect(withProductionOrigins(`<a href="${devOrigin}/"></a><a href="${devOrigin}/compare?dataset=wine#a"></a>`, SITE_ORIGINS)).toBe(
			`<a href="${productionOrigin}/"></a><a href="${productionOrigin}/compare?dataset=wine#a"></a>`,
		);
	});

	it('leaves any other address as it is, a longer port included', () => {
		const markup = '<a href="http://127.0.0.1:246170/"></a><a href="/wine"></a><a href="https://example.test/"></a>';

		expect(withProductionOrigins(markup, SITE_ORIGINS)).toBe(markup);
	});
});

describe('writePrerenderedShell', () => {
	const shell = '<!doctype html><html><head><title>t</title></head><body><div id="root"></div><script type="module" src="/a.js"></script></body></html>';
	const snapshot = {
		desktop: { cards: '<li>d</li>', page: '<p>desktop</p>' },
		isFullTier: false,
		missingStyles: ['.a{color:red}'],
		missingStylesheets: [{ css: '.r{color:blue}', href: '/assets/route.css' }],
		path: '/books',
		phone: { cards: '<li>p</li>', page: '<p>phone</p>' },
	};
	const root = APP_ROOTS['react-rtk'];

	it('writes the styles into the head, each stylesheet carried inline, and the templates and the picker in front of the root', () => {
		const written = writePrerenderedShell(shell, snapshot, root, prerender);
		const { PRERENDER } = prerender;

		expect(written).toContain(
			`<style>#${PRERENDER.hostId} ~ #root { opacity: 0; }</style>` +
				'<style>.r{color:blue}</style><link rel="stylesheet" href="/assets/route.css" disabled media="(max-width: 0)">' +
				'<style>.a{color:red}</style></head>',
		);
		// Linked live, the sheet would hold the first paint for its download.
		expect(written).not.toMatch(/<link rel="stylesheet" href="\/assets\/route\.css">/u);
		expect(written).toContain(
			`<template id="${PRERENDER.phoneTemplateId}"><p>phone</p></template><template id="${PRERENDER.desktopTemplateId}"><p>desktop</p></template>` +
				`<template id="${PRERENDER.phoneCardsTemplateId}"><li>p</li></template><template id="${PRERENDER.desktopCardsTemplateId}"><li>d</li></template>` +
				`<script>${prerender.prerenderPickerScript()}</script><div id="root"></div>`,
		);
		expect(written).toContain(`<template id="${PRERENDER.phoneTemplateId}">`);
	});

	it('marks a full-tier snapshot on both page templates', () => {
		const written = writePrerenderedShell(shell, { ...snapshot, isFullTier: true }, root, prerender);

		const { PRERENDER } = prerender;

		expect(written).toContain(`<template id="${PRERENDER.phoneTemplateId}" ${PRERENDER.fullTierAttribute}>`);
		expect(written).toContain(`<template id="${PRERENDER.desktopTemplateId}" ${PRERENDER.fullTierAttribute}>`);
		expect(written).toContain(`<template id="${PRERENDER.phoneCardsTemplateId}">`);
	});

	it('refuses a shell it already wrote, and one whose root is missing, doubled or above the head’s end', () => {
		const written = writePrerenderedShell(shell, snapshot, root, prerender);

		expect(() => writePrerenderedShell(written, snapshot, root, prerender)).toThrow(/already holds a prerendered page/u);
		expect(() => writePrerenderedShell(shell.replace('<div id="root">', '<div id="app">'), snapshot, root, prerender)).toThrow(/exactly once/u);
		expect(() => writePrerenderedShell(shell.replace('</body>', '<div id="root"></div></body>'), snapshot, root, prerender)).toThrow(/exactly once/u);
		expect(() => writePrerenderedShell('<div id="root"></div><head></head>', snapshot, root, prerender)).toThrow(/no <\/head> before/u);
	});

	it('refuses a stylesheet named by an absolute address, which only the build server could answer', () => {
		expect(() =>
			writePrerenderedShell(shell, { ...snapshot, missingStylesheets: [{ css: '', href: 'http://127.0.0.1:5000/a.css' }] }, root, prerender),
		).toThrow(/site path/u);
	});

	it.each([
		'http://127.0.0.1:24617/',
		'http://localhost:5173/compare?dataset=wine',
		'http://[::1]:3000/',
		'http://0.0.0.0:8080/',
	])('refuses a page that names %s, which only the build machine could answer', (address) => {
		const link = `<a href="${address}">Home</a>`;

		for (const width of ['desktop', 'phone'] as const) {
			expect(() => writePrerenderedShell(shell, { ...snapshot, [width]: { ...snapshot[width], page: link } }, root, prerender)).toThrow(/build machine/u);
			expect(() => writePrerenderedShell(shell, { ...snapshot, [width]: { ...snapshot[width], cards: link } }, root, prerender)).toThrow(/build machine/u);
		}
		expect(() => writePrerenderedShell(shell.replace('</head>', `${link}</head>`), snapshot, root, prerender)).toThrow(/build machine/u);
	});

	it('rewrites a carried stylesheet’s relative url()s as the site paths they named from the sheet', () => {
		const css = '@font-face{src:url("./media/a.woff2")}.b{background:url(../img/b.png?v=1#x)}';
		const written = writePrerenderedShell(shell, { ...snapshot, missingStylesheets: [{ css, href: '/assets/route.css' }] }, root, prerender);

		expect(written).toContain('<style>@font-face{src:url("/assets/media/a.woff2")}.b{background:url(/img/b.png?v=1#x)}</style>');
	});

	it('leaves a carried stylesheet’s site paths, absolute addresses, fragments, data and empty url()s as they are', () => {
		const css = ".a{background:url(/img/a.png)}.b{background:url('https://cdn.test/b.png')}.c{fill:url(#c)}.d{background:url(data:image/png;base64,AA)}.e{background:url()}";
		const written = writePrerenderedShell(shell, { ...snapshot, missingStylesheets: [{ css, href: '/assets/route.css' }] }, root, prerender);

		expect(written).toContain(`<style>${css}</style>`);
	});

	it('disables the shell’s own live links to a sheet it carries, resolved from its <base href>, and no others', () => {
		// Angular's shell: the sheet loaded without blocking (a script switches `print` to `all`), a fallback
		// for no script, and a relative address that resolves from `<base href="/">`.
		const angularShell =
			'<!doctype html><html><head><base href="/"><link rel="stylesheet" href="styles.css" media="print" data-beasties-media="all">' +
			'<noscript><link rel="stylesheet" href="styles.css"></noscript><link rel="stylesheet" href="other.css"></head>' +
			'<body><fe-root></fe-root></body></html>';
		const written = writePrerenderedShell(
			angularShell,
			{ ...snapshot, missingStylesheets: [{ css: '.s{}', href: '/styles.css' }] },
			APP_ROOTS.angular,
			prerender,
		);

		expect(written).toContain('<link disabled rel="stylesheet" href="styles.css" media="print" data-beasties-media="all">');
		expect(written).toContain('<noscript><link rel="stylesheet" href="styles.css"></noscript>');
		expect(written).toContain('<link rel="stylesheet" href="other.css">');
		expect(written).toContain('<style>.s{}</style><link rel="stylesheet" href="/styles.css" disabled media="(max-width: 0)">');
	});

	it('resolves the shell’s links from the route’s path when the shell names no <base href>', () => {
		const nested =
			'<html><head><link rel="stylesheet" href="../a.css"><link rel="stylesheet" href="https://elsewhere.test/a.css">' +
			'<link rel="preload" as="style" href="/a.css"><link rel="stylesheet" disabled href="/a.css"><link rel="stylesheet"></head>' +
			'<body><div id="root"></div></body></html>';
		const written = writePrerenderedShell(nested, { ...snapshot, missingStylesheets: [{ css: '', href: '/a.css' }], path: '/books/deep' }, root, prerender);

		expect(written).toContain('<link disabled rel="stylesheet" href="../a.css">');
		// Another origin's file of the same path, a preload, a link already disabled and one with no address stay.
		expect(written).toContain(
			'<link rel="stylesheet" href="https://elsewhere.test/a.css"><link rel="preload" as="style" href="/a.css"><link rel="stylesheet" disabled href="/a.css"><link rel="stylesheet"><style>',
		);
	});

	it('marks Angular’s styles for its renderer to adopt, and no other app’s', () => {
		const angular = writePrerenderedShell(shell.replace('<div id="root">', '<fe-root>'), snapshot, APP_ROOTS.angular, prerender);

		expect(angular).toContain('<style ng-app-id="ng">.a{color:red}</style>');
		// The shell's own style, which keeps the app's root transparent, is not Angular's to adopt.
		expect(angular).toContain(`<style>#${prerender.PRERENDER.hostId} ~ fe-root { opacity: 0; }</style>`);
		expect(writePrerenderedShell(shell, snapshot, root, prerender)).toContain('<style>.a{color:red}</style>');
	});

	it('angular: the app keeps Angular’s default app id, which the adopted styles name', () => {
		// Angular adopts only `ng-app-id` values equal to its APP_ID; a provider of another id would leave every
		// component style to be added again at boot.
		expect(APP_ROOTS.angular.adoptedStyleAttribute).toBe('ng-app-id="ng"');
		expect(walkRepoFiles(join(REPO_ROOT, 'packages/examples-angular/src')).filter((file) => /\bAPP_ID\b/u.test(readFileSync(file, 'utf8')))).toEqual([]);
	});

	it('keeps a style’s content from closing its element early', () => {
		const written = writePrerenderedShell(shell, { ...snapshot, missingStyles: ['a::after{content:"</style>"}'] }, root, prerender);

		expect(written).toContain('content:"<\\/style>"');
	});
});

describe('the hand-over, in all seven apps', () => {
	it('covers every app', () => {
		expect(Object.keys(HAND_OVER).sort()).toEqual(Object.keys(APP_ROOTS).sort());
	});

	it.each(Object.entries(HAND_OVER).flatMap(([host, entries]) => entries.map(({ call, file }) => [host, file, call] as const)))(
		'%s: %s calls %s',
		(host, file, call) => {
			expect(codeOf(`packages/examples-${host}/${file}`)).toContain(call.includes('(') ? call : `${call}(`);
		},
	);

	it('the shared React page-error screen dismisses it too', () => {
		expect(codeOf('packages/examples-shared/src/app-router/PageErrorScreen.tsx')).toContain('useDismissPrerender(');
	});
});
