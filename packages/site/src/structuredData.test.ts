/**
 * Tests for writing each landing-site page's JSON-LD graph into its HTML: the graph the page's own
 * head describes, the not-found page left alone, and the pages it refuses.
 *
 * @packageDocumentation
 */

import { apexStructuredPage, structuredDataScript } from '@filter-enginez/examples-shared/structured-data';
import { describe, expect, it } from 'vitest';

import { withStructuredData } from './structuredData.js';

/**
 * A page's HTML, as small as the module accepts.
 *
 * @param head - What the head holds.
 * @returns The page.
 */
function pageWith(head: string): string {
	return `<!doctype html>\n<html lang="en">\n\t<head>\n${head}\n\t</head>\n\t<body></body>\n</html>\n`;
}

/** A head with a title and a description, written across lines as the pages write it. */
const HEAD = '\t\t<title>How it works &amp; why</title>\n\t\t<meta\n\t\t\tname="description"\n\t\t\tcontent="Inside the &quot;engine&quot;."\n\t\t/>';

describe('withStructuredData', () => {
	it('writes the graph the page’s own title and description describe, before </head>', () => {
		const html = withStructuredData(pageWith(HEAD), 'how-it-works.html');
		const script = structuredDataScript(apexStructuredPage('/how-it-works', 'How it works & why', 'Inside the "engine".'));

		expect(html).toContain(`\t${script}\n\t</head>`);
		expect(html.match(/application\/ld\+json/gu)).toHaveLength(1);
	});

	it('knows the home and the comparison page by their entries', () => {
		expect(withStructuredData(pageWith(HEAD), 'index.html')).toContain('"@type":"WebPage"');
		expect(withStructuredData(pageWith(HEAD), 'compare.html')).toContain('"@type":"WebApplication"');
	});

	it('leaves the not-found page without a graph', () => {
		expect(withStructuredData(pageWith(HEAD), '404.html')).toBe(pageWith(HEAD));
	});

	it('refuses a page it does not know, one without a title or description, and one that already has a graph', () => {
		expect(() => withStructuredData(pageWith(HEAD), 'pricing.html')).toThrow('pricing.html is not a page this site knows');
		expect(() => withStructuredData(pageWith('\t\t<title>x</title>'), 'index.html')).toThrow('needs a <title> and a <meta name="description">');
		expect(() => withStructuredData(pageWith(`${HEAD}\n\t\t<script type="application/ld+json">{}</script>`), 'index.html')).toThrow('already carries a graph');
	});
});
