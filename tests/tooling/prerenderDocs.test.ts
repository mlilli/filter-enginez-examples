/**
 * The documentation site renders every page at build time and the browser adopts it.
 *
 * @remarks
 * `scripts/prerender-docs.mjs` writes each page, as `examples-docs/src/prerender.tsx` renders it in Node,
 * into its HTML shell, and `examples-docs/src/main.tsx` adopts it (`hydrateRoot`); the step itself checks,
 * in a browser, that every page is in place and adopted without a redraw. What no type checker or
 * browser sees, and what this suite holds:
 *
 * - **The build runs the step, last.** After the shells exist and after the local-only corpus is
 *   stripped, with the build-time render built just before it, outside the deployed output.
 * - **Both sides render the same tree.** The build-time render and the browser's entry both render
 *   `<App />` in `<StrictMode>`, and the entry adopts a root that holds markup rather than replacing it.
 * - **How a shell is written** (`writePrerenderedDocsShell`, `isStylesheetLinked`), on fixtures.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { DOCS_ROOT, isStylesheetLinked, writePrerenderedDocsShell } from '../../scripts/lib/prerender-shells.mjs';
import { REPO_ROOT } from './support/repoFiles.js';

/** The documentation site's package directory. */
const DOCS_PACKAGE = 'packages/examples-docs';

/**
 * A file of the documentation site, as text.
 *
 * @param path - Its path under the package.
 * @returns Its text.
 */
function docsFile(path: string): string {
	return readFileSync(join(REPO_ROOT, DOCS_PACKAGE, path), 'utf8');
}

describe('the documentation site’s build renders its pages, last', () => {
	const steps = (JSON.parse(docsFile('package.json')) as { scripts: { build: string } }).scripts.build.split(' && ');

	it('ends with the step, over the build-time render built just before it', () => {
		expect(steps.at(-1)).toBe('node ../../scripts/prerender-docs.mjs dist node_modules/.prerender/prerender.js');
		expect(steps.at(-2)).toBe('vite build --ssr src/prerender.tsx --outDir node_modules/.prerender');
	});

	it('writes the shells and strips the local-only corpus first: the pages must show the site as it deploys', () => {
		expect(steps.at(-3)).toBe('node ../../scripts/strip-local-corpus.mjs dist');
		expect(steps.at(-4)).toBe('node ../../scripts/write-route-shells.mjs dist --host docs');
	});

	it('builds the render outside the deployed output', () => {
		const wrangler = docsFile('wrangler.jsonc');

		expect(wrangler).toContain('"directory": "./dist"');
		expect(steps.at(-2)).not.toContain('dist');
	});

	it('holds the empty root the step fills, once', () => {
		expect(docsFile('index.html').split(DOCS_ROOT)).toHaveLength(2);
	});
});

describe('the build-time render and the browser render the same tree', () => {
	const entry = docsFile('src/main.tsx');
	const render = docsFile('src/prerender.tsx');

	it('renders <App /> in <StrictMode> on both sides, at one path in the build', () => {
		expect(entry).toMatch(/<StrictMode>\s*<App \/>\s*<\/StrictMode>/u);
		expect(render).toMatch(/<StrictMode>\s*<App location=\{pathname\} \/>\s*<\/StrictMode>/u);
		expect(render).toContain('await prerender(');
	});

	it('adopts a root that holds a page, and renders an empty one from scratch', () => {
		expect(entry).toMatch(/if \(rootElement\.hasChildNodes\(\)\) \{\s*hydrateRoot\(rootElement, app\);\s*\} else \{\s*createRoot\(rootElement\)\.render\(app\);\s*\}/u);
	});
});

describe('isStylesheetLinked', () => {
	it('finds a stylesheet link, either attribute first', () => {
		expect(isStylesheetLinked('<head><link rel="stylesheet" href="/a.css"></head>', '/a.css')).toBe(true);
		expect(isStylesheetLinked('<head><link href="/a.css" crossorigin rel="stylesheet"></head>', '/a.css')).toBe(true);
	});

	it('does not count a preload of the stylesheet, or a link to another file', () => {
		expect(isStylesheetLinked('<head><link rel="preload" as="style" href="/a.css"></head>', '/a.css')).toBe(false);
		expect(isStylesheetLinked('<head><link rel="stylesheet" href="/b.css"></head>', '/a.css')).toBe(false);
	});
});

describe('writePrerenderedDocsShell', () => {
	const shell =
		'<!doctype html><html><head><title>t</title><link rel="preload" as="style" crossorigin href="/assets/index.css"></head>' +
		`<body>${DOCS_ROOT}<script type="module" src="/a.js"></script></body></html>`;
	const page = { missingStyles: ['.a{color:red}</style>'], missingStylesheets: ['/assets/index.css', '/assets/figures.css'], page: '<main><h1>Range</h1></main>' };

	it('writes the page into the root and links its stylesheets, a preloaded one by turning the preload into the link', () => {
		const written = writePrerenderedDocsShell(shell, page);

		expect(written).toContain('<div id="root"><main><h1>Range</h1></main></div><script type="module" src="/a.js"></script>');
		expect(written).toContain('<link rel="stylesheet" crossorigin href="/assets/index.css">');
		expect(written).not.toContain('rel="preload"');
		expect(written.split('href="/assets/index.css"')).toHaveLength(2);
		expect(written).toContain('<link rel="stylesheet" href="/assets/figures.css"><style>.a{color:red}<\\/style></style></head>');
	});

	it('refuses a shell it already wrote, and one whose root is missing, doubled or above the head’s end', () => {
		const written = writePrerenderedDocsShell(shell, page);

		expect(() => writePrerenderedDocsShell(written, page)).toThrow(/exactly once/u);
		expect(() => writePrerenderedDocsShell(shell.replace(DOCS_ROOT, '<div id="app"></div>'), page)).toThrow(/exactly once/u);
		expect(() => writePrerenderedDocsShell(shell.replace('</body>', `${DOCS_ROOT}</body>`), page)).toThrow(/exactly once/u);
		expect(() => writePrerenderedDocsShell(`${DOCS_ROOT}<head></head>`, page)).toThrow(/no <\/head> before/u);
	});

	it('refuses a stylesheet named by an absolute address, which only the build server could answer', () => {
		expect(() => writePrerenderedDocsShell(shell, { ...page, missingStylesheets: ['http://127.0.0.1:5000/a.css'] })).toThrow(/site path/u);
	});
});
