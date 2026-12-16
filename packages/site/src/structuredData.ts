/**
 * `structuredData` — write each landing-site page's JSON-LD graph into its HTML, from the page's own
 * title and description.
 *
 * @remarks
 * The graph itself (the site, the project, the page, its breadcrumb trail) is decided by
 * `examples-shared`'s `structured-data` subpath, which the documentation site's shells use too. This
 * module only finds the page's path, title and description in its HTML and writes the script element
 * before `</head>`, so the words stay where they are written once: in each page's head. The not-found
 * page is left as it is, with no graph, as a page that is not indexed should be.
 *
 * Called by `vite.config.ts`'s `structuredData` plugin, in the build and in the dev server.
 *
 * @packageDocumentation
 */

import { apexStructuredPage, structuredDataScript } from '@filter-enginez/examples-shared/structured-data';

/** Each HTML entry's file name, and the path the page is published at. */
const PAGE_PATHS_BY_ENTRY: ReadonlyMap<string, string> = new Map([
	['compare.html', '/compare'],
	['how-it-works.html', '/how-it-works'],
	['index.html', '/'],
]);

/** The not-found page's entry, which carries no graph. */
const NOT_FOUND_ENTRY = '404.html';

/** The page's `<title>`. */
const TITLE = /<title>([^<]*)<\/title>/u;

/** The page's meta description, written across lines or not. */
const DESCRIPTION = /<meta\s+name="description"\s+content="([^"]*)"/u;

/**
 * Decode the five entities an attribute value or title in these pages may use.
 *
 * @param text - The text as written in the HTML.
 * @returns The text it stands for.
 */
function decodeEntities(text: string): string {
	return text
		.replaceAll('&quot;', '"')
		.replaceAll('&#39;', "'")
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&amp;', '&');
}

/**
 * A page's HTML with its JSON-LD graph written before `</head>`.
 *
 * @param html - The page's HTML.
 * @param entryFileName - Its entry's file name, e.g. `how-it-works.html`.
 * @returns The HTML with the graph, or unchanged for the not-found page.
 * @throws When the entry is not a page this module knows, or its head has no title or description,
 *   or already carries a graph.
 */
export function withStructuredData(html: string, entryFileName: string): string {
	if (entryFileName === NOT_FOUND_ENTRY) {
		return html;
	}

	const path = PAGE_PATHS_BY_ENTRY.get(entryFileName);
	const title = TITLE.exec(html)?.[1];
	const description = DESCRIPTION.exec(html)?.[1];

	if (path === undefined) {
		throw new Error(`structured data: ${entryFileName} is not a page this site knows. Add it to PAGE_PATHS_BY_ENTRY in src/structuredData.ts.`);
	}
	if (title === undefined || description === undefined) {
		throw new Error(`structured data: ${entryFileName} needs a <title> and a <meta name="description"> to describe itself.`);
	}
	if (html.includes('application/ld+json')) {
		throw new Error(`structured data: ${entryFileName} already carries a graph; the build writes it, so remove it from the page.`);
	}

	const script = structuredDataScript(apexStructuredPage(path, decodeEntities(title), decodeEntities(description)));

	return html.replace('</head>', () => `\t${script}\n\t</head>`);
}
