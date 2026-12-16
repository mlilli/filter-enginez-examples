/**
 * The `llms-full.txt` the landing site and the documentation site serve: every page's words in one
 * Markdown file, in navigation order, for a reader that wants the content rather than the links.
 *
 * @remarks
 * ### Where the words come from
 *
 * The same constants the pages render, so the file cannot say something the site does not:
 *
 * - the documentation site: the home's lead and quick start, then each rule, each algorithm, the
 *   playground and the API reference, in sidebar order, from `examples-shared`'s `docs-text` subpath
 *   and the documentation's page catalog;
 * - the landing site: the project as its `llms.txt` describes it, the install command and the demo apps
 *   from their registry, then every section of the how-it-works page from its content module, then
 *   the comparison page.
 *
 * ### Shape
 *
 * An H1 for the file and a `>` summary, then one block per page, each opened by a rule (`---`), an H1
 * with the page's title, a `Source:` line with its absolute URL and a `>` line with its description.
 * Headings inside a page start at H2. Code is fenced. Every link is absolute.
 *
 * The files are committed in each host's `public/` beside `llms.txt` and checked the same way, as
 * file snapshots: `vitest run packages/site/src/sitemap/llmsFullTxt.test.ts --update` rewrites them.
 *
 * @packageDocumentation
 */

import { ALGORITHM_TEXTS, type AlgorithmText, API_GROUPS, DOCS_HOME_LEAD, DOCS_QUICK_START, DOCS_QUICK_START_INTRO, RULE_DOCS, type RuleDoc } from '@filter-enginez/examples-shared/docs-text';
import { HOW_IT_WORKS_ACT_TWO, HOW_IT_WORKS_SECTIONS, type HowItWorksSection } from '@filter-enginez/examples-shared/how-it-works';
import { BRAND_NAME, DOCS_HOME_PATH, docsCanonicalUrl } from '@filter-enginez/examples-shared/page-meta';
import { DOCS_HOME_DESCRIPTION, DOCS_HOME_TITLE, type DocsPage, docsPages } from '@filter-enginez/examples-shared/page-meta-docs';
import { SITE, type VerticalDescriptor, VERTICALS } from '@filter-enginez/examples-shared/verticals';

import { PAGE_PATHS } from '../siteRequestHandler.js';
import { APEX_PAGES, llmsTxtOrigin, PROJECT_SUMMARY, SITE_DETAILS } from './llmsTxt.js';

/** A host that serves an `llms-full.txt`. */
export type LlmsFullTxtHost = 'docs' | 'site';

/** One page of the file. */
export interface LlmsFullTxtPage {
	/** Its title, the page's H1 in the file. */
	readonly title: string;
	/** Its absolute URL. */
	readonly url: string;
	/** What it is, in a sentence. */
	readonly description: string;
	/** Its words, as Markdown blocks: paragraphs, `##` headings, fenced code. */
	readonly blocks: readonly string[];
}

/** One host's file, before rendering. */
export interface LlmsFullTxtDocument {
	/** The file's H1. */
	readonly title: string;
	/** The `>` summary. */
	readonly summary: string;
	/** The pages, in navigation order. */
	readonly pages: readonly LlmsFullTxtPage[];
}

/** The command the landing site's install box shows. */
export const INSTALL_COMMAND = 'pnpm add @filter-enginez/core';

/**
 * A fenced code block.
 *
 * @param code - The code.
 * @param language - Its language, for the fence.
 * @returns The block.
 */
function fenced(code: string, language = 'ts'): string {
	return `\`\`\`${language}\n${code}\n\`\`\``;
}

/**
 * The documentation page a catalog entry is published at.
 *
 * @param path - The page's path on the documentation site.
 * @returns The page.
 * @throws When the catalog has no page at the path, so a renamed page fails the render.
 */
function docsPage(path: string): DocsPage {
	const page = docsPages().find((candidate) => candidate.path === path);

	if (page === undefined) {
		throw new Error(`llms-full.txt: the documentation has no page at ${path}.`);
	}

	return page;
}

/**
 * A documentation page as a page of the file, with its catalog's description.
 *
 * @param path - Its path on the documentation site.
 * @param blocks - Its words.
 * @returns The page.
 */
function docsFilePage(path: string, blocks: readonly string[]): LlmsFullTxtPage {
	const { description, name } = docsPage(path);

	return { blocks, description, title: name, url: docsCanonicalUrl(path) };
}

/**
 * A rule's page: its summary, its explanation, its examples, and how it is built.
 *
 * @param rule - The rule.
 * @returns The page.
 */
export function rulePage(rule: RuleDoc): LlmsFullTxtPage {
	const seeAlso = (rule.seeAlso ?? []).map((id) => docsPage(`/rules/${id}`).name);
	const examples = rule.examples.flatMap((example) => [...(example.caption === undefined ? [] : [example.caption]), fenced(example.code)]);

	return docsFilePage(`/rules/${rule.id}`, [
		`${rule.name} (${rule.tagline}). ${rule.simple}`,
		rule.advanced,
		`Built with the \`${rule.factory}()\` factory. ${rule.serializable ? 'It round-trips through a JSON config.' : 'It holds a function, so it does not round-trip through a JSON config.'}`,
		'## Examples',
		...examples,
		...(rule.exampleData === undefined ? [] : ['The data the examples filter:', fenced(rule.exampleData)]),
		...(seeAlso.length === 0 ? [] : [`See also: ${seeAlso.join(', ')}.`]),
	]);
}

/**
 * An algorithm's page: its summary, its explanation and its measured speedup.
 *
 * @param algorithm - The algorithm.
 * @returns The page.
 */
export function algorithmPage(algorithm: AlgorithmText): LlmsFullTxtPage {
	return docsFilePage(`/algorithms/${algorithm.id}`, [
		`${algorithm.name} (${algorithm.tagline}). ${algorithm.simple}`,
		algorithm.advanced,
		...(algorithm.speedup === undefined ? [] : [`Measured speedup: ${algorithm.speedup}.`]),
	]);
}

/**
 * The documentation site's file.
 *
 * @returns The document.
 */
function docsDocument(): LlmsFullTxtDocument {
	const home: LlmsFullTxtPage = {
		blocks: [DOCS_HOME_LEAD, '## Quick start', DOCS_QUICK_START_INTRO, fenced(DOCS_QUICK_START)],
		description: DOCS_HOME_DESCRIPTION,
		title: DOCS_HOME_TITLE,
		url: docsCanonicalUrl(DOCS_HOME_PATH),
	};
	const algorithms = ALGORITHM_TEXTS.map(algorithmPage);
	const playground = docsFilePage('/playground', [
		'The playground runs in the browser and needs JavaScript. Pick a dataset (books or wine, about 10,000 records each), edit the JSON config and press Run: the page runs the real engine and shows how many records match, with a sample of them. The same config runs unchanged in a plain Node process.',
	]);
	const api = docsFilePage(
		'/api',
		API_GROUPS.flatMap((group) => [
			`## ${group.title}`,
			`From \`${group.from}\`. ${group.blurb}`,
			group.entries.map((entry) => `- \`${entry.signature}\`: ${entry.description}`).join('\n'),
		]),
	);

	return {
		pages: [home, ...RULE_DOCS.map(rulePage), ...algorithms, playground, api],
		summary: DOCS_HOME_DESCRIPTION,
		title: `${DOCS_HOME_TITLE}: the full text`,
	};
}

/**
 * A demo app as a line of the landing site's list.
 *
 * @param descriptor - The app.
 * @returns The Markdown list item.
 */
function demoItem({ blurb, name, productionOrigin }: VerticalDescriptor): string {
	return `- [${name}](${productionOrigin}/): ${blurb}`;
}

/**
 * A how-it-works section: its heading, its words and its code.
 *
 * @param section - The section.
 * @returns The blocks.
 */
function howItWorksBlocks(section: HowItWorksSection): readonly string[] {
	return [`## ${section.title}`, section.body, fenced(section.code)];
}

/**
 * The landing site's words for one of its pages.
 *
 * @param path - The page's path.
 * @returns Its link text and note from `llms.txt`.
 * @throws When the page has no words there.
 */
function apexPage(path: string): { readonly note: string; readonly title: string } {
	const page = APEX_PAGES.get(path);

	if (page === undefined) {
		throw new Error(`llms-full.txt: the apex page ${path} has no words. Add it to APEX_PAGES in src/sitemap/llmsTxt.ts.`);
	}

	return page;
}

/**
 * The landing site's file.
 *
 * @param apexPagePaths - The apex pages other than the home; the Worker's `PAGE_PATHS` by default.
 * @returns The document.
 */
function siteDocument(apexPagePaths: readonly string[]): LlmsFullTxtDocument {
	const origin = SITE.productionOrigin;
	const home: LlmsFullTxtPage = {
		blocks: [
			...SITE_DETAILS,
			'## Install',
			fenced(INSTALL_COMMAND, 'sh'),
			'Then add the binding for your stack, such as `@filter-enginez/react-signals` for React or `@filter-enginez/angular-rxjs` for Angular.',
			'## Demos',
			VERTICALS.map(demoItem).join('\n'),
			`## Documentation\n\nEvery rule and algorithm, a playground and the API reference: ${docsCanonicalUrl(DOCS_HOME_PATH)}`,
		],
		description: PROJECT_SUMMARY,
		title: BRAND_NAME,
		url: `${origin}/`,
	};
	const pages = apexPagePaths.map((path): LlmsFullTxtPage => {
		const { note, title } = apexPage(path);
		const blocks
			= path === '/how-it-works'
				? [
					...HOW_IT_WORKS_SECTIONS.filter((section) => section.group === 'core').flatMap(howItWorksBlocks),
					`## ${HOW_IT_WORKS_ACT_TWO.title}`,
					HOW_IT_WORKS_ACT_TWO.lead,
					...HOW_IT_WORKS_SECTIONS.filter((section) => section.group === 'beyond').flatMap(howItWorksBlocks),
				]
				: [note];

		return { blocks, description: note, title, url: `${origin}${path}` };
	});

	return { pages: [home, ...pages], summary: PROJECT_SUMMARY, title: `${BRAND_NAME}: the full text` };
}

/**
 * One host's file.
 *
 * @param host - The host.
 * @param apexPagePaths - The apex pages other than the home; the Worker's `PAGE_PATHS` by default.
 * @returns The document.
 */
export function llmsFullTxtDocument(host: LlmsFullTxtHost, apexPagePaths: readonly string[] = PAGE_PATHS): LlmsFullTxtDocument {
	return host === 'docs' ? docsDocument() : siteDocument(apexPagePaths);
}

/**
 * The address a host serves its file at.
 *
 * @param host - The host.
 * @returns The absolute URL.
 */
export function llmsFullTxtUrl(host: LlmsFullTxtHost): string {
	return `${llmsTxtOrigin(host)}/llms-full.txt`;
}

/**
 * Render a file.
 *
 * @param document - The document, from {@link llmsFullTxtDocument}.
 * @returns The Markdown, ending in a newline.
 */
export function renderLlmsFullTxt({ pages, summary, title }: LlmsFullTxtDocument): string {
	const blocks = [
		`# ${title}`,
		`> ${summary}`,
		...pages.flatMap((page) => ['---', `# ${page.title}`, `Source: ${page.url}`, `> ${page.description}`, ...page.blocks]),
	];

	return `${blocks.join('\n\n')}\n`;
}
