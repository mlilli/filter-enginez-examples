/**
 * `page-meta/structuredData` — the social tags and the JSON-LD graph a page of the landing site or the
 * documentation site carries in its head.
 *
 * @remarks
 * ### One graph per page
 *
 * Every indexed page carries one `<script type="application/ld+json">` holding one `@graph`: the
 * site's `WebSite` node, the project's `SoftwareSourceCode` node (the one entity every page is about),
 * then a node for the page itself, `WebPage` for a site's home, `TechArticle` for an explanation and
 * `WebApplication` for an interactive tool. The nodes point at each other by `@id` (`isPartOf` the
 * site, `about` the project), so a reader joins them without guessing. A page below a home also gets
 * a separate `BreadcrumbList` node: the Schema.org validator warns about `breadcrumb` as a property
 * of an article, so the trail stands on its own. A page that is not indexed carries no graph at all.
 *
 * ### Escaped for a script element
 *
 * The JSON sits inside a `<script>`, where the HTML parser ends the element at the first `</script`
 * whatever the JSON means. Every `<` is written `\u003c`, which JSON reads as the same character, so
 * no text a page describes can close the element early.
 *
 * ### Social tags
 *
 * {@link socialTags} writes the Open Graph and Twitter card tags for one page: its own title,
 * description and URL, `og:type` by kind (`article` for an explanation, `website` otherwise), and the
 * one social card every host serves, with its type, size and alt text.
 *
 * Pure: strings in, strings out. The landing site's build writes the graph into each page
 * (`packages/site/vite.config.ts`), and the documentation site's build writes both into each page's
 * shell (`scripts/write-route-shells.mjs`, through `hostPages.ts`).
 *
 * @packageDocumentation
 */

import { SITE } from '../verticals/verticals.js';
import { BRAND_NAME } from './pageMeta.js';

/** What a page is, for its graph node and its `og:type`. */
export type StructuredPageKind = 'application' | 'article' | 'home';

/** One step of a page's breadcrumb trail above it. */
export interface Crumb {
	/** The page's name, as the trail shows it. */
	readonly name: string;
	/** Its path on the same origin, e.g. `/`. */
	readonly path: string;
}

/** The site a page belongs to. */
export interface StructuredSite {
	/** The origin, no trailing slash, e.g. `https://docs.filterenginez.com`. */
	readonly origin: string;
	/** The site's name, for its `WebSite` node and `og:site_name`. */
	readonly name: string;
	/** What the site is, in a sentence. */
	readonly description: string;
}

/** One page, as its head describes it. */
export interface StructuredPage {
	/** The site it belongs to. */
	readonly site: StructuredSite;
	/** Its path on the site, e.g. `/rules/range`, `/` for the home. */
	readonly path: string;
	/** Its `<title>`. */
	readonly title: string;
	/** Its meta description; an empty one falls back to the site's description. */
	readonly description: string;
	/** What it is. */
	readonly kind: StructuredPageKind;
	/** The pages above it, from the home down, not including itself; empty for a home. */
	readonly crumbs: readonly Crumb[];
}

/** The project's author, the publisher of every site. */
export const AUTHOR = { name: 'Michael Lilli', url: 'https://github.com/mlilli' } as const;

/** The social card every host serves at its root, 1200 × 630. */
export const SOCIAL_CARD = {
	alt: 'The Filter EngineZ logomark and wordmark on a dark background',
	height: 630,
	path: '/og-card.png',
	type: 'image/png',
	width: 1200,
} as const;

/** The project in one sentence, as its `SoftwareSourceCode` node describes it. */
export const PROJECT_DESCRIPTION
	= 'A generic, isomorphic, framework-agnostic TypeScript data filter engine, for filtering arbitrarily-complex data on arbitrarily-shaped datasets, anywhere JavaScript runs.';

/** The `@id` of the project's node, the entity every page is about. */
export const SOFTWARE_ID = `${SITE.productionOrigin}/#software`;

/**
 * The project's node, the same on every page of every site.
 *
 * @returns The `SoftwareSourceCode` node.
 */
function softwareNode(): object {
	return {
		'@id': SOFTWARE_ID,
		'@type': 'SoftwareSourceCode',
		author: personNode(),
		codeRepository: 'https://github.com/mlilli/filter-enginez',
		description: PROJECT_DESCRIPTION,
		license: 'https://www.apache.org/licenses/LICENSE-2.0',
		name: BRAND_NAME,
		programmingLanguage: 'TypeScript',
		runtimePlatform: ['Web browser', 'Node.js', 'Web Worker'],
		sameAs: ['https://www.npmjs.com/org/filter-enginez', 'https://github.com/mlilli/filter-enginez-examples'],
		url: `${SITE.productionOrigin}/`,
	};
}

/**
 * The author, as a node.
 *
 * @returns The `Person` node.
 */
function personNode(): object {
	return { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url };
}

/**
 * A page's absolute URL.
 *
 * @param site - Its site.
 * @param path - Its path.
 * @returns The URL.
 */
function absolute(site: StructuredSite, path: string): string {
	return `${site.origin}${path}`;
}

/**
 * The description a page's graph and tags use: its own, or its site's when it has none.
 *
 * @param page - The page.
 * @returns The description.
 */
function descriptionOf(page: StructuredPage): string {
	return page.description === '' ? page.site.description : page.description;
}

/**
 * The node for the page itself.
 *
 * @param page - The page.
 * @param websiteId - Its site's `@id`.
 * @returns The `WebPage`, `TechArticle` or `WebApplication` node.
 */
function pageNode(page: StructuredPage, websiteId: string): object {
	const url = absolute(page.site, page.path);
	const description = descriptionOf(page);
	const isPartOf = { '@id': websiteId };
	const about = { '@id': SOFTWARE_ID };

	switch (page.kind) {
		case 'application':
			return {
				'@id': `${url}#app`,
				'@type': 'WebApplication',
				about,
				applicationCategory: 'DeveloperApplication',
				browserRequirements: 'Requires JavaScript.',
				description,
				isAccessibleForFree: true,
				isPartOf,
				name: page.title,
				operatingSystem: 'Any',
				url,
			};
		case 'article':
			return {
				'@id': `${url}#article`,
				'@type': 'TechArticle',
				about,
				author: personNode(),
				description,
				headline: page.title,
				image: absolute(page.site, SOCIAL_CARD.path),
				inLanguage: 'en',
				isPartOf,
				url,
			};
		default:
			return { '@id': `${url}#webpage`, '@type': 'WebPage', about, description, inLanguage: 'en', isPartOf, name: page.title, url };
	}
}

/**
 * A page's JSON-LD graph.
 *
 * @param page - The page.
 * @returns The document: `@context` and one `@graph` of the site, the project, the page and, below a
 *   home, its breadcrumb trail.
 */
export function structuredDataGraph(page: StructuredPage): object {
	const websiteId = `${page.site.origin}/#website`;
	const website = {
		'@id': websiteId,
		'@type': 'WebSite',
		description: page.site.description,
		inLanguage: 'en',
		name: page.site.name,
		publisher: personNode(),
		url: absolute(page.site, '/'),
	};
	const trail = [...page.crumbs, { name: page.title, path: page.path }];
	const breadcrumbs = page.crumbs.length === 0
		? []
		: [
			{
				'@type': 'BreadcrumbList',
				itemListElement: trail.map((crumb, index) => ({
					'@type': 'ListItem',
					item: absolute(page.site, crumb.path),
					name: crumb.name,
					position: index + 1,
				})),
			},
		];

	return { '@context': 'https://schema.org', '@graph': [website, softwareNode(), pageNode(page, websiteId), ...breadcrumbs] };
}

/**
 * A page's graph as the script element its head carries, with every `<` escaped.
 *
 * @param page - The page.
 * @returns `<script type="application/ld+json">…</script>`.
 */
export function structuredDataScript(page: StructuredPage): string {
	return `<script type="application/ld+json">${JSON.stringify(structuredDataGraph(page)).replaceAll('<', String.raw`\u003c`)}</script>`;
}

/**
 * Escape text for an HTML attribute value in double quotes.
 *
 * @param text - The text.
 * @returns The escaped text.
 */
function escapeAttribute(text: string): string {
	return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/**
 * The `og:type` a page carries.
 *
 * @param kind - What the page is.
 * @returns `article` for an explanation, `website` for a home or a tool.
 */
export function openGraphType(kind: StructuredPageKind): 'article' | 'website' {
	return kind === 'article' ? 'article' : 'website';
}

/**
 * A page's Open Graph and Twitter card tags.
 *
 * @param page - The page.
 * @returns The tags, one per line, in a fixed order.
 */
export function socialTags(page: StructuredPage): readonly string[] {
	const image = absolute(page.site, SOCIAL_CARD.path);
	const description = descriptionOf(page);
	const tag = (attribute: 'name' | 'property', key: string, content: number | string): string =>
		`<meta ${attribute}="${key}" content="${escapeAttribute(String(content))}" />`;

	return [
		tag('property', 'og:type', openGraphType(page.kind)),
		tag('property', 'og:site_name', page.site.name),
		tag('property', 'og:url', absolute(page.site, page.path)),
		tag('property', 'og:title', page.title),
		tag('property', 'og:description', description),
		tag('property', 'og:image', image),
		tag('property', 'og:image:type', SOCIAL_CARD.type),
		tag('property', 'og:image:width', SOCIAL_CARD.width),
		tag('property', 'og:image:height', SOCIAL_CARD.height),
		tag('property', 'og:image:alt', SOCIAL_CARD.alt),
		tag('name', 'twitter:card', 'summary_large_image'),
		tag('name', 'twitter:title', page.title),
		tag('name', 'twitter:description', description),
		tag('name', 'twitter:image', image),
		tag('name', 'twitter:image:alt', SOCIAL_CARD.alt),
	];
}

/** The landing site, `filterenginez.com`. */
export const APEX_SITE: StructuredSite = {
	description: PROJECT_DESCRIPTION,
	name: BRAND_NAME,
	origin: SITE.productionOrigin,
};

/**
 * What each landing-site page is, by its path.
 *
 * @remarks
 * A `Map`, so a page added to the site without an entry here fails the build (see
 * {@link apexStructuredPage}) rather than shipping a guess.
 */
const APEX_PAGE_KINDS: ReadonlyMap<string, StructuredPageKind> = new Map([
	['/', 'home'],
	['/compare', 'application'],
	['/how-it-works', 'article'],
]);

/**
 * A landing-site page, as its head describes it.
 *
 * @param path - Its path: `/`, or one of the Worker's page paths.
 * @param title - Its `<title>`.
 * @param description - Its meta description.
 * @returns The page: the home, the how-it-works article or the comparison tool, each below the home.
 * @throws When the path is not a page this module knows.
 */
export function apexStructuredPage(path: string, title: string, description: string): StructuredPage {
	const kind = APEX_PAGE_KINDS.get(path);

	if (kind === undefined) {
		throw new Error(`structured data: ${path} is not a landing-site page. Add it to APEX_PAGE_KINDS in examples-shared/src/page-meta/structuredData.ts.`);
	}

	return { crumbs: path === '/' ? [] : [{ name: BRAND_NAME, path: '/' }], description, kind, path, site: APEX_SITE, title };
}
