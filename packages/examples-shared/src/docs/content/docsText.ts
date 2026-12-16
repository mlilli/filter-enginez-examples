/**
 * The documentation's words with none of its React: the home's quick start, every rule, every
 * algorithm and the API reference.
 *
 * @remarks
 * For a reader that needs the text and not the pages, such as the landing site's build, which writes
 * the documentation site's `llms-full.txt` from it. The pages read the same constants, so the file and
 * the site say the same thing. React-free and import-free apart from the catalogs' own modules.
 *
 * @packageDocumentation
 */

export { ALGORITHM_TEXTS, type AlgorithmId, type AlgorithmText } from './algorithmsText.js';
export { API_GROUPS, type ApiEntry, type ApiGroup } from './apiContent.js';
export { RULE_DOCS } from './rulesContent.js';
export { type CodeExample, type RuleDoc } from './types.js';

/** The documentation home's opening paragraph: what the engine is and what the documentation covers. */
export const DOCS_HOME_LEAD
	= 'A generic, isomorphic, framework-agnostic TypeScript filter engine — arbitrarily complex filters over arbitrarily shaped data, computed client-side (and server-side, unchanged). These docs cover every filter rule, the algorithms that make them fast, a live playground, and the API.';

/** The words before the quick-start snippet. */
export const DOCS_QUICK_START_INTRO
	= 'Build an engine over your data, add rules (or load a JSON config), and read the results. Rules are inert data; the engine composes them and keeps the result set up to date.';

/** The quick-start snippet. */
export const DOCS_QUICK_START = `import { createFilterEngine, inSet, range } from '@filter-enginez/core';

const engine = createFilterEngine({ sourceData: wines });
engine.addRule('color', inSet('color', ['red']));
engine.addRule('price', range('priceUsd', { min: 20, max: 60 }));

engine.getResults();      // the matching records
engine.getResultCount();  // …or just the count`;
