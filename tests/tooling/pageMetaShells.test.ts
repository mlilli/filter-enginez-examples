/**
 * Every app's source HTML shell names its hub and carries no canonical of its own, and every app
 * writes each route's head as it navigates.
 *
 * @remarks
 * Each demo app is a single-page app (SvelteKit renders on the server too). Its build copies the one
 * source shell into a shell per page, writing that page's title, description and canonical into each
 * (`scripts/write-route-shells.mjs`, checked by `routeShells.test.ts`). Two failures here are silent
 * in every other gate:
 *
 * - **A static `<link rel="canonical">` in the source shell** would be copied into every page's shell,
 *   naming the hub as the canonical page for every route, and a search engine would fold the dataset
 *   pages into the hub and drop them. (The build refuses such a shell, too.)
 * - **An app that stops writing the route's head** would show the first page's head after every
 *   client-side navigation, which nothing but a crawler notices.
 *
 * So this pins that each shell carries the hub's title and description exactly as the verticals
 * registry spells them (the documentation site's, as `page-meta-docs` spells them) and no canonical,
 * and that each app's router calls the shared page-meta helpers. `examples-shared/page-meta` decides
 * the values and has its own suites. Read as text; this project resolves no workspace packages.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './support/repoFiles.js';

/**
 * Read a repository file as text.
 *
 * @param path - Repo-relative path.
 * @returns The contents.
 */
function readRepoFile(path: string): string {
	return readFileSync(resolve(REPO_ROOT, path), 'utf8');
}

/** The verticals registry's source. */
const REGISTRY = readRepoFile('packages/examples-shared/src/verticals/verticals.ts');

/**
 * A vertical's hub title and description, parsed out of the registry.
 *
 * @param id - The vertical id.
 * @returns The two strings.
 */
function hubMeta(id: string): { readonly description: string; readonly title: string } {
	const entry = new RegExp(`id: '${id}',[\\s\\S]*?pageDescription:\\s*'([^']*)',\\s*pageTitle: '([^']*)'`, 'u').exec(REGISTRY);

	return { description: entry?.[1] ?? '', title: entry?.[2] ?? '' };
}

/** Each app's HTML shell, and the source that writes each route's head. */
const APPS = [
	{ id: 'react-rtk', shell: 'packages/examples-react-rtk/index.html', writer: 'packages/examples-react-rtk/src/App.tsx', writes: /const PAGE_META = docsHostedPageMeta\('react-rtk'\);[\s\S]*?<AppRouter pageMeta=\{PAGE_META\}/u },
	{ id: 'react-plain', shell: 'packages/examples-react-plain/index.html', writer: 'packages/examples-react-plain/src/App.tsx', writes: /const PAGE_META = docsHostedPageMeta\('react-plain'\);[\s\S]*?<AppRouter pageMeta=\{PAGE_META\}/u },
	{ id: 'vue', shell: 'packages/examples-vue/index.html', writer: 'packages/examples-vue/src/router.ts', writes: /router\.afterEach\([\s\S]*?applyPageMeta\(document, verticalPageMeta\('vue', to\.path\)\)/u },
	{ id: 'angular', shell: 'packages/examples-angular/src/index.html', writer: 'packages/examples-angular/src/app/app.component.ts', writes: /NavigationEnd[\s\S]*?applyPageMeta\(document, verticalPageMeta\('angular',/u },
	{ id: 'vanilla', shell: 'packages/examples-vanilla/index.html', writer: 'packages/examples-vanilla/src/main.ts', writes: /onNavigate:[\s\S]*?applyPageMeta\(document, verticalPageMeta\('vanilla', pathname\)\)/u },
] as const;

/**
 * Each SvelteKit app's package, and how its root layout reads the current path: SvelteKit 2 from the
 * `$page` store, SvelteKit 3 from `page` in `$app/state`. The layout renders the head on the server.
 */
const SVELTEKIT_APPS = [
	{ id: 'sveltekit', pathname: String.raw`\$page\.url\.pathname` },
	{ id: 'sveltekit3', pathname: String.raw`page\.url\.pathname` },
] as const;

describe('the registry the shells are checked against', () => {
	it('gives every vertical a hub title and description', () => {
		for (const id of ['react-rtk', 'react-plain', 'sveltekit', 'sveltekit3', 'vue', 'angular', 'vanilla']) {
			const { description, title } = hubMeta(id);

			expect(title, id).toMatch(/^Filter EngineZ · /u);
			expect(description.length, id).toBeGreaterThan(60);
		}
	});
});

describe.each(APPS)('$id', ({ id, shell, writer, writes }) => {
	const html = readRepoFile(shell);

	it('carries the hub’s title and description in its shell, as the registry spells them', () => {
		const { description, title } = hubMeta(id);

		expect(html).toContain(`<title>${title}</title>`);
		expect(html).toContain(`content="${description}"`);
	});

	it('carries no canonical link in its shell, which would name the hub for every route', () => {
		expect(html).not.toContain('rel="canonical"');
	});

	it('writes each route’s head as it navigates, through the shared helpers', () => {
		expect(readRepoFile(writer)).toMatch(writes);
	});
});

describe('the documentation site', () => {
	const html = readRepoFile('packages/examples-docs/index.html');
	const meta = readRepoFile('packages/examples-shared/src/page-meta/docsPageMeta.ts');
	const brandName = /export const BRAND_NAME = '([^']*)';/u.exec(readRepoFile('packages/examples-shared/src/page-meta/pageMeta.ts'))?.[1] ?? '';
	// The catalog's entries, one top-level `id` each, at the array's entry indent.
	const ruleCount = readRepoFile('packages/examples-shared/src/docs/content/rulesContent.ts').match(/^\t\tid: '[^']+',$/gmu)?.length ?? 0;

	/**
	 * The home's description as page-meta-docs builds it, from the brand name and the rule catalog's
	 * length, the two values its template reads.
	 *
	 * @returns The description, or `''` when the source no longer builds it from a template.
	 */
	function homeDescription(): string {
		const template = /export const DOCS_HOME_DESCRIPTION\s*=\s*`([^`]*)`;/u.exec(meta)?.[1] ?? '';

		return template.replace('${BRAND_NAME}', brandName).replace('${String(RULE_DOCS.length)}', String(ruleCount));
	}

	it('reads the brand name and a populated rule catalog, so the checks below are not vacuous', () => {
		expect(brandName).toBe('Filter EngineZ');
		expect(ruleCount).toBeGreaterThan(10);
	});

	it('carries its home’s title and description in its shell, as page-meta-docs spells them', () => {
		const description = homeDescription();

		expect(meta).toContain('export const DOCS_HOME_TITLE = `${BRAND_NAME} — Documentation`;');
		expect(html).toContain('<title>Filter EngineZ — Documentation</title>');
		expect(description.length).toBeGreaterThan(60);
		expect(description, 'the template reads only the brand name and the rule count').not.toContain('${');
		expect(html).toContain(`content="${description}"`);
		expect(html).not.toContain('rel="canonical"');
	});

	it('counts the rules as the catalog does, in the description’s source and everywhere the shell states it', () => {
		// The count comes from the catalog, never a number typed into the description: a rule added to
		// the catalog would leave a typed one stale in every documentation page's head and every llms.txt.
		expect(meta).toContain('the ${String(RULE_DOCS.length)}-rule filter catalog');

		const stated = [...html.matchAll(/\b(\d+)-rule filter catalog/gu)].map(([, count]) => Number(count));

		// The description, once: each page's social tags are written into its own shell from the same
		// catalog (`hostPageHeadTags`), so the source shell carries none.
		expect(stated).toHaveLength(1);
		expect(stated, `the shell must say "${String(ruleCount)}-rule", the catalog's size`).toEqual([ruleCount]);
	});

	it('writes each route’s head as it navigates, for the documentation at the site’s root', () => {
		const app = readRepoFile('packages/examples-docs/src/App.tsx');

		expect(app).toContain('<AppRouter location={location} pageMeta={docsPageMetaFor} routes={ROUTES} />');
		// On demand, as the React apps load it: a static import would pin the catalog into the entry
		// chunk and leave every dynamic import of it ineffective.
		expect(app).toContain("(await import('@filter-enginez/examples-shared/page-meta-docs')).docsPageMeta(pathname, DOCS_SITE_BASE_PATH)");
		expect(app).not.toMatch(/^import [^;]*from '@filter-enginez\/examples-shared\/page-meta-docs';$/mu);
		expect(app).toContain('docsRouteAt(DOCS_SITE_BASE_PATH)');
	});
});

describe.each(SVELTEKIT_APPS)('$id', ({ id, pathname }) => {
	const shell = `packages/examples-${id}/src/app.html`;

	it('renders the title, description and canonical in its root layout, on the server', () => {
		const layout = readRepoFile(`packages/examples-${id}/src/routes/+layout.svelte`);

		expect(layout).toMatch(new RegExp(String.raw`verticalPageMeta\('${id}', ${pathname}\)`, 'u'));
		expect(layout).toMatch(/<svelte:head>[\s\S]*<title>\{meta\.title\}<\/title>[\s\S]*<link rel="canonical" href=\{meta\.canonicalUrl\} \/>/u);
	});

	it('leaves the title to the layout: none in the shell, none in a page', () => {
		expect(readRepoFile(shell)).not.toContain('<title>');
		expect(readRepoFile(shell)).not.toContain('rel="canonical"');
		for (const page of ['+page.svelte', '+error.svelte', 'books/+page.svelte', 'books-server/+page.svelte', 'wine/+page.svelte', 'wine-server/+page.svelte', 'real-estate/+page.svelte']) {
			expect(readRepoFile(`packages/examples-${id}/src/routes/${page}`), page).not.toContain('<title>');
		}
	});
});
