/**
 * Tests for the `llms-full.txt` the landing site and the documentation site serve: every page in
 * navigation order, each with its source and description, the words the pages render, and each
 * committed copy equal to what the content modules produce.
 *
 * @remarks
 * The committed copies (`public/llms-full.txt` in the site's and the documentation's packages) are
 * file snapshots: a content change that alters a file fails this suite until the copy is rewritten,
 * with `vitest run packages/site/src/sitemap/llmsFullTxt.test.ts --update`.
 *
 * @packageDocumentation
 */

import { ALGORITHM_TEXTS, API_GROUPS, DOCS_QUICK_START, RULE_DOCS } from '@filter-enginez/examples-shared/docs-text';
import { HOW_IT_WORKS_ACT_TWO, HOW_IT_WORKS_SECTIONS } from '@filter-enginez/examples-shared/how-it-works';
import { docsPages } from '@filter-enginez/examples-shared/page-meta-docs';
import { VERTICALS } from '@filter-enginez/examples-shared/verticals';
import { describe, expect, it } from 'vitest';

import { PAGE_PATHS } from '../siteRequestHandler.js';
import { algorithmPage, INSTALL_COMMAND, llmsFullTxtDocument, type LlmsFullTxtHost, llmsFullTxtUrl, renderLlmsFullTxt, rulePage } from './llmsFullTxt.js';
import { llmsTxtDocument, renderLlmsTxt } from './llmsTxt.js';
import { sitemapEntries } from './sitemap.js';

/** Every page the sitemap lists. */
const SITEMAP_URLS: ReadonlySet<string> = new Set(sitemapEntries().map((entry) => entry.loc));

/** The two hosts, and where each committed copy lives, relative to this file. */
const COMMITTED_COPIES: Readonly<Record<LlmsFullTxtHost, string>> = {
	docs: '../../../examples-docs/public/llms-full.txt',
	site: '../../public/llms-full.txt',
};

describe('each host’s document', () => {
	it('lists every documentation page in sidebar order, the home first', () => {
		const urls = llmsFullTxtDocument('docs').pages.map((page) => page.url);

		expect(urls).toEqual(['https://docs.filterenginez.com/', ...docsPages().map((page) => `https://docs.filterenginez.com${page.path}`)]);
	});

	it('lists the landing site’s home, then each page the Worker serves', () => {
		const urls = llmsFullTxtDocument('site').pages.map((page) => page.url);

		expect(urls).toEqual(['https://filterenginez.com/', ...PAGE_PATHS.map((path) => `https://filterenginez.com${path}`)]);
	});

	it.each(['docs', 'site'] as const)('%s gives every page a title, a description, words, and a URL the sitemap lists', (host) => {
		const { pages } = llmsFullTxtDocument(host);

		expect(pages.filter((page) => page.title === '' || page.description === '' || page.blocks.length === 0)).toEqual([]);
		expect(pages.map((page) => page.url).filter((url) => !SITEMAP_URLS.has(url))).toEqual([]);
	});

	it('carries every rule’s and algorithm’s explanation, every example, the quick start and every API entry', () => {
		const text = renderLlmsFullTxt(llmsFullTxtDocument('docs'));

		for (const rule of RULE_DOCS) {
			expect(text).toContain(rule.advanced);
			for (const example of rule.examples) {
				expect(text).toContain(example.code);
			}
		}
		for (const algorithm of ALGORITHM_TEXTS) {
			expect(text).toContain(algorithm.advanced);
		}
		for (const entry of API_GROUPS.flatMap((group) => group.entries)) {
			expect(text).toContain(`\`${entry.signature}\``);
		}
		expect(text).toContain(DOCS_QUICK_START);
	});

	it('carries the landing site’s install command, every demo and every how-it-works section, act two between the two acts', () => {
		const text = renderLlmsFullTxt(llmsFullTxtDocument('site'));
		const actTwo = text.indexOf(`## ${HOW_IT_WORKS_ACT_TWO.title}`);

		expect(text).toContain(INSTALL_COMMAND);
		for (const { productionOrigin } of VERTICALS) {
			expect(text).toContain(`](${productionOrigin}/)`);
		}
		for (const section of HOW_IT_WORKS_SECTIONS) {
			const at = text.indexOf(`## ${section.title}\n\n${section.body}`);

			expect(at, section.id).toBeGreaterThan(-1);
			expect(at > actTwo, section.id).toBe(section.group === 'beyond');
			expect(text).toContain(section.code);
		}
	});

	it('refuses an apex page it has no words for', () => {
		expect(() => llmsFullTxtDocument('site', ['/pricing'])).toThrow('the apex page /pricing has no words');
	});

	it('is served beside each host’s llms.txt, which points to it', () => {
		expect(llmsFullTxtUrl('docs')).toBe('https://docs.filterenginez.com/llms-full.txt');
		expect(llmsFullTxtUrl('site')).toBe('https://filterenginez.com/llms-full.txt');
		expect(renderLlmsTxt(llmsTxtDocument('docs'))).toContain(llmsFullTxtUrl('docs'));
		expect(renderLlmsTxt(llmsTxtDocument('site'))).toContain(llmsFullTxtUrl('site'));
	});
});

describe('a rule’s and an algorithm’s page', () => {
	const [range] = RULE_DOCS.filter((rule) => rule.id === 'range');
	const [roaring] = ALGORITHM_TEXTS;

	it('writes a rule’s sample data and its see-also list when it has them, and neither when it does not', () => {
		if (range === undefined) {
			throw new Error('the catalog has no range rule');
		}

		const withData = rulePage({ ...range, exampleData: '[{ "price": 25 }]', seeAlso: ['value'], serializable: false });
		const bare = rulePage({ ...range, exampleData: undefined, seeAlso: [] });

		expect(withData.blocks).toContain('The data the examples filter:');
		expect(withData.blocks).toContain('```ts\n[{ "price": 25 }]\n```');
		expect(withData.blocks).toContain('See also: ValueRule.');
		expect(withData.blocks.join('\n')).toContain('so it does not round-trip through a JSON config');
		expect(bare.blocks.filter((block) => block.startsWith('See also') || block.startsWith('The data'))).toEqual([]);
		expect(() => rulePage({ ...range, seeAlso: ['no-such-rule'] })).toThrow('the documentation has no page at /rules/no-such-rule');
	});

	it('writes an algorithm’s speedup only when it has one', () => {
		if (roaring === undefined) {
			throw new Error('the catalog has no algorithms');
		}

		expect(algorithmPage(roaring).blocks.at(-1)).toBe(`Measured speedup: ${roaring.speedup ?? ''}.`);
		expect(algorithmPage({ ...roaring, speedup: undefined }).blocks).toHaveLength(2);
	});
});

describe('renderLlmsFullTxt', () => {
	it('writes the H1, the summary, then each page after a rule with its title, source and description', () => {
		const text = renderLlmsFullTxt({
			pages: [
				{ blocks: ['First.', '## Part', '```ts\ncode()\n```'], description: 'The home.', title: 'Home', url: 'https://example.com/' },
				{ blocks: ['Second.'], description: 'A page.', title: 'Page', url: 'https://example.com/page' },
			],
			summary: 'What it is.',
			title: 'Example: the full text',
		});

		expect(text).toBe(
			`${[
				'# Example: the full text',
				'> What it is.',
				'---',
				'# Home',
				'Source: https://example.com/',
				'> The home.',
				'First.',
				'## Part',
				'```ts\ncode()\n```',
				'---',
				'# Page',
				'Source: https://example.com/page',
				'> A page.',
				'Second.',
			].join('\n\n')}\n`,
		);
	});
});

describe('the committed copies', () => {
	it.each(['docs', 'site'] as const)('%s serves what the content modules produce', async (host) => {
		await expect(renderLlmsFullTxt(llmsFullTxtDocument(host))).toMatchFileSnapshot(COMMITTED_COPIES[host]);
	});
});
