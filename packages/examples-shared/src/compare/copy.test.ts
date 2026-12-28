/**
 * Tests for the `/compare` copy that counts.
 *
 * @remarks
 * Its own file rather than more of `core.test.ts`, which sits near the 500-line cap.
 *
 * **What makes these worth asserting at all**, given they are four one-line template strings: the
 * failure they guard against is not a logic error but a NUMBER IN PROSE that stops being true when
 * the registry changes, with nothing in the copy itself edited — including in an accessible name.
 * So the assertions here are about the CONTRACT (the count tracks the registry; both arms of the
 * phrasing are exercised), not about the wording, which is free to change.
 *
 * @packageDocumentation
 */

import { describe, expect, it } from 'vitest';

import { VERTICALS } from '../verticals/verticals.js';
import {
	COMPARE_DATASETS,
	compareButtonTitle,
	compareEmptyHint,
	compareHeading,
	compareListLabel,
	verticalsServing,
} from './core.js';

/** The dataset served by exactly three verticals — the reason none of this can be a constant. */
const THREE_ROW_DATASET = 'wine-server';

/** A dataset served by all seven. */
const SEVEN_ROW_DATASET = 'books';

describe('verticalsServing', () => {
	it('returns the seven-vertical set for a browser dataset and the three-vertical set for the server one', () => {
		expect(verticalsServing(SEVEN_ROW_DATASET)).toHaveLength(VERTICALS.length);
		expect(verticalsServing(THREE_ROW_DATASET).map((descriptor) => descriptor.id)).toEqual([
			'sveltekit',
			'sveltekit3',
			'vanilla',
		]);
	});
});

describe('the copy that counts', () => {
	it.each([
		['compareButtonTitle', compareButtonTitle],
		['compareEmptyHint', compareEmptyHint],
		['compareHeading', compareHeading],
		['compareListLabel', compareListLabel],
	])('%s never says "seven" (or the old "six") for a three-vertical dataset', (_name, build) => {
		const copy = build(THREE_ROW_DATASET);

		// The hard-coded count, asserted as an ABSENCE. A regression here would be someone introducing
		// a constant, and the constant's exact wording is what to watch for.
		expect(copy).not.toContain('seven');
		expect(copy).not.toContain('7');
		expect(copy).not.toContain('six');
		expect(copy).not.toContain('6');
	});

	it.each([
		['compareButtonTitle', compareButtonTitle],
		['compareEmptyHint', compareEmptyHint],
		['compareHeading', compareHeading],
		['compareListLabel', compareListLabel],
	])('%s is non-empty for every dataset', (_name, build) => {
		// Vacuity guard. Every assertion above is satisfied by the empty string, and a template literal
		// that lost its body would pass all of them — the same failure `hasComparableState` legislates
		// against on the URL side.
		for (const dataset of COMPARE_DATASETS) {
			expect(build(dataset).length, `${_name} was empty for ${dataset}`).toBeGreaterThan(10);
		}
	});

	it('says "all N" with each dataset’s own count: "all 3" for three and "all 7" for seven', () => {
		// No dataset is served by two apps any more — three datasets are seven-wide and `wine-server` is
		// three — so the phrase has no "both" arm, and each width is asserted with its own number.
		expect(compareButtonTitle(THREE_ROW_DATASET)).toContain('all 3');
		expect(compareButtonTitle(SEVEN_ROW_DATASET)).toContain(`all ${VERTICALS.length}`);
		expect(VERTICALS).toHaveLength(7);
	});

	it.each([
		['compareButtonTitle', compareButtonTitle],
		['compareEmptyHint', compareEmptyHint],
	])('%s opens with the word the button shows, which is its accessible name (WCAG 2.5.3)', (_name, build) => {
		for (const dataset of COMPARE_DATASETS) {
			expect(build(dataset)).toMatch(/^Compare\b/u);
		}
	});

	it('counts the rows the page will actually render, not the registry', () => {
		// The claim the whole module exists to make, phrased against `verticalsServing` rather than
		// against a literal: the number in the copy is the number of rows below it. A count taken from
		// `VERTICALS.length` would satisfy every other assertion here and still be wrong on the one
		// dataset that matters.
		for (const dataset of COMPARE_DATASETS) {
			expect(compareListLabel(dataset)).toBe(`The ${verticalsServing(dataset).length} demo apps`);
		}
	});
});
