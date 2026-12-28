/**
 * The pure half of `../prerender-routes.mjs` and `../prerender-docs.mjs`: where each host's app root sits
 * in its HTML, which routes a host prerenders, and how a snapshot or a build-time render is written into
 * a page's shell.
 *
 * @remarks
 * Kept apart from the browser-driving script so `tests/tooling` can check it without a browser. The
 * ids and attributes come from `examples-shared`'s `prerender-core` (`PRERENDER`), the one place the
 * build step, the apps and the server read them.
 *
 * @packageDocumentation
 */

import { join } from 'node:path';

import { REPO_ROOT } from './route-shells.mjs';
import { importTypeScript } from './typescript-source.mjs';

/** `examples-shared`'s prerender module: the constants and the inlined picker. */
export const PRERENDER_MODULE = join(REPO_ROOT, 'packages/examples-shared/src/prerender/index.ts');

/**
 * Each prerendering host's app root: the selector its booted page is read from, and the opening tag the
 * snapshot is written in front of in the shell. Every shell holds that tag exactly once.
 *
 * Angular also names the attribute it adopts a head `<style>` by. Angular adds each component's styles as a
 * `<style>` when it boots, after the webfonts have usually arrived, and a stylesheet added then makes the
 * browser redraw text painted in a fallback face (`font-display: optional`) in the webfont: the snapshot's
 * text visibly changes face while the visitor reads it. Its renderer adopts a head `<style ng-app-id="…">`
 * with the same text instead of adding one (its server-rendering path), so the shell's copies of those styles
 * carry the attribute, with the app's id: `ng`, Angular's default, which the app does not change.
 *
 * @type {Readonly<Record<import('./prerender-shells.d.mts').PrerenderHost, import('./prerender-shells.d.mts').AppRoot>>}
 */
export const APP_ROOTS = {
	angular: { adoptedStyleAttribute: 'ng-app-id="ng"', selector: 'fe-root', sibling: 'fe-root', tag: '<fe-root>' },
	'react-plain': { selector: '#root', sibling: '#root', tag: '<div id="root">' },
	'react-rtk': { selector: '#root', sibling: '#root', tag: '<div id="root">' },
	sveltekit: { selector: 'body > div[style="display: contents"]', sibling: 'div[style="display: contents"] > *', tag: '<div style="display: contents">' },
	sveltekit3: { selector: 'body > div[style="display: contents"]', sibling: 'div[style="display: contents"] > *', tag: '<div style="display: contents">' },
	vanilla: { selector: '#app', sibling: '#app', tag: '<div id="app">' },
	vue: { selector: '#app', sibling: '#app', tag: '<div id="app">' },
};

/** The documentation site's app root, empty, as `examples-docs/index.html` and every shell built from it hold it. */
export const DOCS_ROOT = '<div id="root"></div>';

/**
 * Load the prerender constants and the picker's source.
 *
 * @returns {Promise<import('./prerender-shells.d.mts').PrerenderModule>} The module.
 */
export async function loadPrerenderModule() {
	return /** @type {import('./prerender-shells.d.mts').PrerenderModule} */ (await importTypeScript(PRERENDER_MODULE));
}

/**
 * The verticals registry's apps and their routes.
 *
 * @returns {Promise<readonly import('./prerender-shells.d.mts').VerticalRoutes[]>} Each app's id and routes.
 */
export async function loadVerticalRoutes() {
	const { VERTICALS } = /** @type {{ VERTICALS: readonly import('./prerender-shells.d.mts').VerticalRoutes[] }} */ (
		await importTypeScript(join(REPO_ROOT, 'packages/examples-shared/src/verticals/verticals.ts'))
	);

	return VERTICALS;
}

/**
 * The two addresses of every site a page can link to, from the verticals registry: each app's, and the
 * landing site's.
 *
 * @returns {Promise<readonly import('./prerender-shells.d.mts').SiteOrigins[]>} Each site's origins.
 */
export async function loadSiteOrigins() {
	const { SITE, VERTICALS } = /** @type {{ SITE: import('./prerender-shells.d.mts').SiteOrigins, VERTICALS: readonly import('./prerender-shells.d.mts').SiteOrigins[] }} */ (
		await importTypeScript(join(REPO_ROOT, 'packages/examples-shared/src/verticals/verticals.ts'))
	);

	return [SITE, ...VERTICALS];
}

/**
 * A snapshot's markup with each link to another of the sites as the deployed page has it.
 *
 * @remarks
 * The apps choose those links by the host serving the page (`examples-shared`'s `compare/origins.ts`),
 * and the build's browser reads the page from this machine, so it reads the development addresses.
 *
 * @param {string} markup - The markup the browser read.
 * @param {readonly import('./prerender-shells.d.mts').SiteOrigins[]} sites - {@link loadSiteOrigins}.
 * @returns {string} It, every development origin replaced by the same site's production origin.
 */
export function withProductionOrigins(markup, sites) {
	return sites.reduce(
		// Not followed by a digit, so one port is never taken for the start of a longer one.
		(text, { devOrigin, productionOrigin }) => text.replaceAll(new RegExp(`${RegExp.escape(devOrigin)}(?!\\d)`, 'gu'), productionOrigin),
		markup,
	);
}

/**
 * The dataset routes a host prerenders: every client-booted dataset route it serves, and its
 * server-backed ones unless the host renders those on the server itself (SvelteKit).
 *
 * @param {import('./prerender-shells.d.mts').PrerenderHost} host - The host.
 * @param {readonly string[]} routes - Its routes, from the verticals registry.
 * @param {import('./prerender-shells.d.mts').PrerenderModule} prerender - {@link loadPrerenderModule}.
 * @returns {string[]} The paths, in the registry's order.
 */
export function prerenderedRoutes(host, routes, prerender) {
	return routes.filter(
		(path) =>
			prerender.CLIENT_DATASET_ROUTE_PATHS.includes(path) ||
			(host !== 'sveltekit' && host !== 'sveltekit3' && prerender.SERVER_DATASET_ROUTE_PATHS.includes(path)),
	);
}

/**
 * Whether a shell links a stylesheet as one: a `<link rel="stylesheet">` with that `href`, either
 * attribute first. A `<link rel="preload" as="style">` of the same file does not count.
 *
 * @remarks
 * The documentation pages preload their whole stylesheet and the site's code attaches it later. On a
 * prerendered page that later attachment restyles text already painted, and by then the webfonts are
 * in: text drawn in its fallback face (`font-display: optional`, too late for the first paint) would
 * redraw in the webfont. Linked from the shell, the stylesheet is in before the first paint, and the
 * code finds it already attached.
 *
 * @param {string} shell - The shell.
 * @param {string} href - The stylesheet's site path.
 * @returns {boolean} `true` when a `<link>` in the shell has both `rel="stylesheet"` and that `href`.
 */
export function isStylesheetLinked(shell, href) {
	return [...shell.matchAll(/<link\b[^>]*>/giu)].some(([tag]) => /\brel="stylesheet"/iu.test(tag) && tag.includes(`href="${href}"`));
}

/**
 * Escape text for an attribute value or a `<style>` element's neighbor: only what could end the context.
 *
 * @param {string} value - The text.
 * @returns {string} It, with `&`, `"` and `<` escaped.
 */
function escapeAttribute(value) {
	return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

/**
 * Refuse any stylesheet address but a site path.
 *
 * @param {readonly string[]} hrefs - The addresses.
 * @throws {Error} When one is not a site path: an absolute address names the build server's port.
 */
function requireSitePaths(hrefs) {
	const absolute = hrefs.filter((href) => !href.startsWith('/'));

	if (absolute.length > 0) {
		throw new Error(`a stylesheet must be a site path, not an address the build alone can reach: ${absolute.join(', ')}`);
	}
}

/** An address only the machine that serves it can reach. */
const LOCAL_ADDRESS = /(?:\b127\.0\.0\.1|\blocalhost|\[::1\]|(?<![\d.])0\.0\.0\.0)(?::\d+)?[^\s"'<>]*/giu;

/**
 * Refuse a page that names an address on the build machine: a visitor who follows it reaches nothing.
 *
 * @param {string} page - The page's HTML.
 * @returns {string} The page.
 * @throws {Error} When it holds one, naming each.
 */
function requireNoLocalAddress(page) {
	const local = [...new Set([...page.matchAll(LOCAL_ADDRESS)].map(([address]) => address))];

	if (local.length > 0) {
		throw new Error(`the page would name an address on the build machine: ${local.join(', ')}`);
	}

	return page;
}

/**
 * Inline `<style>` elements, their content kept from closing the element early.
 *
 * @param {readonly string[]} styles - Their contents.
 * @param {string} [styleAttribute] - An attribute for each, which the app adopts it by.
 * @returns {string} The elements.
 */
function styleElements(styles, styleAttribute) {
	return styles.map((css) => `<style${styleAttribute === undefined ? '' : ` ${styleAttribute}`}>${css.replaceAll('</style', '<\\/style')}</style>`).join('');
}

/**
 * The head elements a documentation page needs and its shell lacks: the booted page's stylesheets, as
 * render-blocking links, then its inline styles.
 *
 * @param {import('./prerender-shells.d.mts').SnapshotStyles} snapshot - What the browser read.
 * @returns {string} The elements.
 * @throws {Error} When a stylesheet is not a site path.
 */
function snapshotStyles(snapshot) {
	requireSitePaths(snapshot.missingStylesheets);

	return [...snapshot.missingStylesheets.map((href) => `<link rel="stylesheet" href="${escapeAttribute(href)}">`), styleElements(snapshot.missingStyles)].join('');
}

/**
 * A stylesheet's CSS as a page carries it inline: each relative `url()` rewritten as the site path it
 * named from the stylesheet's own address (Angular's sheet names `./media/…`), since in the page it
 * would resolve from the page's address instead.
 *
 * @param {string} css - The stylesheet's text.
 * @param {string} href - Its site path.
 * @returns {string} The CSS, every `url()` a site path, an absolute address, a fragment or data.
 */
function cssForPage(css, href) {
	return css.replaceAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gu, (match, quote, value) => {
		if (value === '' || /^(?:[a-z][\d+.a-z-]*:|\/|#)/iu.test(value)) {
			return match;
		}

		const url = new URL(value, `https://site${href}`);

		return `url(${quote}${url.pathname}${url.search}${url.hash}${quote})`;
	});
}

/**
 * The link a page writes for a stylesheet it carries inline: disabled, so it styles nothing and is never
 * fetched, as SvelteKit links each stylesheet it inlines. It tells the app's code the file is in: Vite's
 * preload helper, before it adds a stylesheet a dynamically imported chunk needs, looks for a
 * `<link rel="stylesheet">` of that address, disabled or not, and adds none when it finds one.
 *
 * @param {string} href - The stylesheet's site path.
 * @returns {string} The link.
 */
function carriedStylesheetLink(href) {
	return `<link rel="stylesheet" href="${escapeAttribute(href)}" disabled media="(max-width: 0)">`;
}

/**
 * The head elements a route's snapshot needs and its shell lacks: the booted page's stylesheets, inline,
 * each with its {@link carriedStylesheetLink}, then its inline styles.
 *
 * @param {import('./prerender-shells.d.mts').RouteSnapshot} snapshot - What the browser read.
 * @param {string} [styleAttribute] - An attribute for each inline style, which the app adopts it by.
 * @returns {string} The elements.
 * @throws {Error} When a stylesheet is not a site path.
 */
function routeStyles(snapshot, styleAttribute) {
	requireSitePaths(snapshot.missingStylesheets.map(({ href }) => href));

	return [
		...snapshot.missingStylesheets.map(({ css, href }) => `${styleElements([cssForPage(css, href)])}${carriedStylesheetLink(href)}`),
		styleElements(snapshot.missingStyles, styleAttribute),
	].join('');
}

/**
 * A shell's head with each of its own stylesheet links to a sheet the snapshot carries inline disabled:
 * live, it would fetch the CSS a second time and turn it on again once fetched. Angular's shell links
 * its sheet that way (`media="print"`, which a script at the end of the body switches to `all`), from
 * a relative address that resolves from the head's `<base href>`. A `<noscript>` link is left alone: it
 * is text to a browser that runs scripts.
 *
 * @param {string} head - The shell up to its `</head>`.
 * @param {string} path - The route's path, which the shell is served at.
 * @param {readonly string[]} carried - The site paths of the sheets the snapshot carries inline.
 * @returns {string} The head.
 */
function disableShellLinksTo(head, path, carried) {
	const page = new URL(path, 'https://site');
	const base = new URL(/<base\b[^>]*\bhref="([^"]*)"/iu.exec(head)?.[1] ?? page.pathname, page);
	const quoted = [...head.matchAll(/<noscript>[\s\S]*?<\/noscript>/giu)].map(({ 0: text, index }) => [index, index + text.length]);

	return head.replaceAll(/<link\b[^>]*>/giu, (tag, at) => {
		const href = /\bhref="([^"]*)"/iu.exec(tag)?.[1];
		const url = href === undefined ? undefined : new URL(href, base);

		if (
			url === undefined ||
			url.origin !== page.origin ||
			!carried.includes(url.pathname) ||
			!/\brel="stylesheet"/iu.test(tag) ||
			/\sdisabled\b/iu.test(tag) ||
			quoted.some(([start, end]) => at >= start && at < end)
		) {
			return tag;
		}

		return tag.replace(/^<link\b/iu, '<link disabled');
	});
}

/**
 * Write a route's snapshot into its shell.
 *
 * @remarks
 * Into the head go the stylesheets the booted page had and the shell does not (the Vite apps load their
 * CSS from JavaScript, Angular adds its component styles at run time), so the snapshot is styled as the
 * live page was from the first paint and no stylesheet arrives later to restyle it. The page carries each
 * stylesheet inline, as SvelteKit's pages do: linked, it would hold the first paint for a round trip and
 * its download, which on a slow connection is most of the wait. Each gets a disabled link
 * ({@link carriedStylesheetLink}), so the app's code finds it in and adds it no more, and the shell's own
 * links to it are disabled ({@link disableShellLinksTo}). No font preloads beyond the shell's own:
 * the text paints at once in its size-matched fallback face (`font-display: swap`), and every byte
 * requested ahead of that first paint delays it on a slow connection. In front of the app root go the two page templates, the two
 * cards templates and the inline picker; the root itself is untouched, so the app boots into it as on
 * any other page.
 *
 * @param {string} shell - The route's HTML shell as the build wrote it.
 * @param {import('./prerender-shells.d.mts').RouteSnapshot} snapshot - What the browser read.
 * @param {import('./prerender-shells.d.mts').AppRoot} root - The host's app root.
 * @param {import('./prerender-shells.d.mts').PrerenderModule} prerender - {@link loadPrerenderModule}.
 * @returns {string} The prerendered shell.
 * @throws {Error} When the shell already holds a snapshot, or does not hold the root tag exactly once, or
 *   when the page would name an address on the build machine.
 */
export function writePrerenderedShell(shell, snapshot, root, prerender) {
	const { PRERENDER } = prerender;

	if (shell.includes(`id="${PRERENDER.phoneTemplateId}"`)) {
		throw new Error('the shell already holds a prerendered page; is the step running twice over one build?');
	}

	const rootAt = shell.indexOf(root.tag);

	if (rootAt === -1 || shell.indexOf(root.tag, rootAt + 1) !== -1) {
		throw new Error(`the shell must hold the app root "${root.tag}" exactly once`);
	}

	const headEnd = shell.indexOf('</head>');

	if (headEnd === -1 || headEnd > rootAt) {
		throw new Error('the shell has no </head> before its app root');
	}

	const pageAttributes = snapshot.isFullTier ? ` ${PRERENDER.fullTierAttribute}` : '';
	const styles = [
		// The app's root stays transparent while the snapshot's layer exists (`prerender-core` says why).
		`<style>#${PRERENDER.hostId} ~ ${root.sibling} { opacity: 0; }</style>`,
		routeStyles(snapshot, root.adoptedStyleAttribute),
	].join('');
	const head = disableShellLinksTo(
		shell.slice(0, headEnd),
		snapshot.path,
		snapshot.missingStylesheets.map(({ href }) => href),
	);
	const body = [
		`<template id="${PRERENDER.phoneTemplateId}"${pageAttributes}>${snapshot.phone.page}</template>`,
		`<template id="${PRERENDER.desktopTemplateId}"${pageAttributes}>${snapshot.desktop.page}</template>`,
		`<template id="${PRERENDER.phoneCardsTemplateId}">${snapshot.phone.cards}</template>`,
		`<template id="${PRERENDER.desktopCardsTemplateId}">${snapshot.desktop.cards}</template>`,
		`<script>${prerender.prerenderPickerScript()}</script>`,
	].join('');

	return requireNoLocalAddress(`${head}${styles}${shell.slice(headEnd, rootAt)}${body}${shell.slice(rootAt)}`);
}

/**
 * Write a documentation page's snapshot into its shell.
 *
 * @remarks
 * Simpler than {@link writePrerenderedShell}: the markup is the page as React renders it at build time,
 * the same at every width (the layout is CSS's), and the browser adopts it (`hydrateRoot`) rather than
 * replacing it. So it goes straight into the app root, and the stylesheets the page loads in the browser
 * are linked from the head, so the page is styled as the live one from the first paint and no stylesheet
 * arrives later to restyle it ({@link isStylesheetLinked} says why that matters): a stylesheet the shell
 * preloads by turning its preload into the link, any other by a link of its own.
 *
 * @param {string} shell - The page's HTML shell as the build wrote it.
 * @param {import('./prerender-shells.d.mts').DocsSnapshot} snapshot - The page's markup and the styles it needs.
 * @returns {string} The prerendered shell.
 * @throws {Error} When the shell does not hold the empty root exactly once (a second run over one build
 *   finds it filled), or holds it before its `</head>`.
 */
export function writePrerenderedDocsShell(shell, snapshot) {
	const rootAt = shell.indexOf(DOCS_ROOT);

	if (rootAt === -1 || shell.indexOf(DOCS_ROOT, rootAt + 1) !== -1) {
		throw new Error(`the shell must hold the empty app root "${DOCS_ROOT}" exactly once; is the step running twice over one build?`);
	}

	const headEnd = shell.indexOf('</head>');

	if (headEnd === -1 || headEnd > rootAt) {
		throw new Error('the shell has no </head> before its app root');
	}

	const rootOpen = DOCS_ROOT.slice(0, DOCS_ROOT.indexOf('</div>'));
	// A stylesheet the shell already preloads is linked by turning that preload into the link, which
	// keeps its place and its `crossorigin`: a second link without it would fetch the file a second time.
	let head = shell.slice(0, headEnd);
	const added = snapshot.missingStylesheets.filter((href) => {
		const preload = [...head.matchAll(/<link\b[^>]*>/giu)]
			.map(([tag]) => tag)
			.find((tag) => /\brel="preload"/iu.test(tag) && /\bas="style"/iu.test(tag) && tag.includes(`href="${href}"`));

		if (preload === undefined) {
			return true;
		}
		head = head.replace(preload, preload.replace(/\s+as="style"/iu, '').replace(/\brel="preload"/iu, 'rel="stylesheet"'));

		return false;
	});

	return `${head}${snapshotStyles({ ...snapshot, missingStylesheets: added })}${shell.slice(headEnd, rootAt)}${rootOpen}${snapshot.page}</div>${shell.slice(rootAt + DOCS_ROOT.length)}`;
}
