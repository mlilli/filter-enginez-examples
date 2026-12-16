/**
 * Tests for the social tags and the JSON-LD graph of a landing-site or documentation page: the node
 * each kind of page gets, the links between the nodes, the breadcrumb trail, the fallbacks and the
 * escaping.
 *
 * @packageDocumentation
 */

import { describe, expect, it } from 'vitest';

import {
	APEX_SITE,
	apexStructuredPage,
	AUTHOR,
	openGraphType,
	PROJECT_DESCRIPTION,
	SOCIAL_CARD,
	socialTags,
	SOFTWARE_ID,
	structuredDataGraph,
	structuredDataScript,
	type StructuredPage,
	type StructuredSite,
} from './structuredData.js';

/** A site for the tests, on its own origin. */
const SITE: StructuredSite = { description: 'A site for tests.', name: 'Test site', origin: 'https://test.example' };

/**
 * A page of {@link SITE}.
 *
 * @param overrides - What differs from a plain article below the home.
 * @returns The page.
 */
function page(overrides: Partial<StructuredPage> = {}): StructuredPage {
	return {
		crumbs: [{ name: 'Home', path: '/' }],
		description: 'What the page says.',
		kind: 'article',
		path: '/guide',
		site: SITE,
		title: 'The guide',
		...overrides,
	};
}

/**
 * A graph's nodes.
 *
 * @param target - The page.
 * @returns The `@graph` array, typed loosely for reading.
 */
function nodes(target: StructuredPage): readonly Record<string, unknown>[] {
	return (structuredDataGraph(target) as { '@graph': Record<string, unknown>[] })['@graph'];
}

describe('structuredDataGraph', () => {
	it('gives every page the site, the project, then the page, linked by @id', () => {
		const [website, software, own] = nodes(page());

		expect(structuredDataGraph(page())).toMatchObject({ '@context': 'https://schema.org' });
		expect(website).toEqual({
			'@id': 'https://test.example/#website',
			'@type': 'WebSite',
			description: 'A site for tests.',
			inLanguage: 'en',
			name: 'Test site',
			publisher: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
			url: 'https://test.example/',
		});
		expect(software).toMatchObject({
			'@id': SOFTWARE_ID,
			'@type': 'SoftwareSourceCode',
			codeRepository: 'https://github.com/mlilli/filter-enginez',
			description: PROJECT_DESCRIPTION,
			license: 'https://www.apache.org/licenses/LICENSE-2.0',
			name: 'Filter EngineZ',
			runtimePlatform: ['Web browser', 'Node.js', 'Web Worker'],
			sameAs: ['https://www.npmjs.com/org/filter-enginez', 'https://github.com/mlilli/filter-enginez-examples'],
		});
		expect(own).toMatchObject({ about: { '@id': SOFTWARE_ID }, isPartOf: { '@id': 'https://test.example/#website' } });
	});

	it('makes an explanation a TechArticle with its author and the social card, and no breadcrumb property', () => {
		const [, , article] = nodes(page());

		expect(article).toEqual({
			'@id': 'https://test.example/guide#article',
			'@type': 'TechArticle',
			about: { '@id': SOFTWARE_ID },
			author: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
			description: 'What the page says.',
			headline: 'The guide',
			image: 'https://test.example/og-card.png',
			inLanguage: 'en',
			isPartOf: { '@id': 'https://test.example/#website' },
			url: 'https://test.example/guide',
		});
	});

	it('makes a tool a WebApplication, and a home a WebPage', () => {
		const [, , application] = nodes(page({ kind: 'application', path: '/try', title: 'Try it' }));
		const [, , home] = nodes(page({ crumbs: [], kind: 'home', path: '/', title: 'Home' }));

		expect(application).toMatchObject({
			'@id': 'https://test.example/try#app',
			'@type': 'WebApplication',
			applicationCategory: 'DeveloperApplication',
			isAccessibleForFree: true,
			name: 'Try it',
			operatingSystem: 'Any',
			url: 'https://test.example/try',
		});
		expect(home).toEqual({
			'@id': 'https://test.example/#webpage',
			'@type': 'WebPage',
			about: { '@id': SOFTWARE_ID },
			description: 'What the page says.',
			inLanguage: 'en',
			isPartOf: { '@id': 'https://test.example/#website' },
			name: 'Home',
			url: 'https://test.example/',
		});
	});

	it('adds a separate BreadcrumbList below a home, ending at the page itself', () => {
		const graph = nodes(page({ crumbs: [{ name: 'Home', path: '/' }, { name: 'Guides', path: '/guides' }], path: '/guides/one', title: 'One' }));

		expect(graph).toHaveLength(4);
		expect(graph[3]).toEqual({
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', item: 'https://test.example/', name: 'Home', position: 1 },
				{ '@type': 'ListItem', item: 'https://test.example/guides', name: 'Guides', position: 2 },
				{ '@type': 'ListItem', item: 'https://test.example/guides/one', name: 'One', position: 3 },
			],
		});
		expect(nodes(page({ crumbs: [], kind: 'home', path: '/' }))).toHaveLength(3);
	});

	it('falls back to the site’s description for a page that has none', () => {
		const [, , article] = nodes(page({ description: '' }));

		expect(article).toMatchObject({ description: 'A site for tests.' });
	});
});

describe('structuredDataScript', () => {
	it('writes the graph as one ld+json script that parses back to it', () => {
		const script = structuredDataScript(page());
		const json = /^<script type="application\/ld\+json">(.*)<\/script>$/u.exec(script)?.[1] ?? '';

		expect(JSON.parse(json)).toEqual(structuredDataGraph(page()));
	});

	it('escapes every < so no text the page describes can close the element', () => {
		const script = structuredDataScript(page({ description: 'Ends early </script><script>alert(1)</script>', title: 'a < b' }));
		const json = /^<script type="application\/ld\+json">(.*)<\/script>$/u.exec(script)?.[1] ?? '';

		expect(json).not.toContain('<');
		expect(json).toContain(String.raw`\u003c/script>`);
		expect(nodes(page({ title: 'a < b' }))[2]).toMatchObject({ headline: 'a < b' });
		expect(JSON.stringify(JSON.parse(json))).toContain('</script><script>alert(1)</script>');
	});
});

describe('socialTags', () => {
	it('writes the Open Graph and Twitter card tags in order, with the page’s own words and the social card', () => {
		expect(socialTags(page())).toEqual([
			'<meta property="og:type" content="article" />',
			'<meta property="og:site_name" content="Test site" />',
			'<meta property="og:url" content="https://test.example/guide" />',
			'<meta property="og:title" content="The guide" />',
			'<meta property="og:description" content="What the page says." />',
			'<meta property="og:image" content="https://test.example/og-card.png" />',
			'<meta property="og:image:type" content="image/png" />',
			'<meta property="og:image:width" content="1200" />',
			'<meta property="og:image:height" content="630" />',
			`<meta property="og:image:alt" content="${SOCIAL_CARD.alt}" />`,
			'<meta name="twitter:card" content="summary_large_image" />',
			'<meta name="twitter:title" content="The guide" />',
			'<meta name="twitter:description" content="What the page says." />',
			'<meta name="twitter:image" content="https://test.example/og-card.png" />',
			`<meta name="twitter:image:alt" content="${SOCIAL_CARD.alt}" />`,
		]);
	});

	it('escapes the page’s words for an attribute, and falls back to the site’s description', () => {
		const tags = socialTags(page({ description: '', title: 'Rock & "roll" <now>' }));

		expect(tags).toContain('<meta property="og:title" content="Rock &amp; &quot;roll&quot; &lt;now&gt;" />');
		expect(tags).toContain('<meta name="twitter:description" content="A site for tests." />');
	});
});

describe('openGraphType', () => {
	it('is article for an explanation and website for a home or a tool', () => {
		expect(openGraphType('article')).toBe('article');
		expect(openGraphType('home')).toBe('website');
		expect(openGraphType('application')).toBe('website');
	});
});

describe('apexStructuredPage', () => {
	it('makes the home a home, how-it-works an article and compare a tool, each below the home', () => {
		expect(apexStructuredPage('/', 'Home', 'About.')).toEqual({ crumbs: [], description: 'About.', kind: 'home', path: '/', site: APEX_SITE, title: 'Home' });
		expect(apexStructuredPage('/how-it-works', 'How', 'Inside.')).toMatchObject({ crumbs: [{ name: 'Filter EngineZ', path: '/' }], kind: 'article' });
		expect(apexStructuredPage('/compare', 'Compare', 'Side by side.')).toMatchObject({ crumbs: [{ name: 'Filter EngineZ', path: '/' }], kind: 'application' });
		expect(APEX_SITE.origin).toBe('https://filterenginez.com');
		expect(SOFTWARE_ID).toBe('https://filterenginez.com/#software');
	});

	it('refuses a page it has no kind for', () => {
		expect(() => apexStructuredPage('/pricing', 'Pricing', 'Free.')).toThrow('/pricing is not a landing-site page. Add it to APEX_PAGE_KINDS');
	});
});
