/**
 * The `$app/state` module this package's component tests run against.
 *
 * @remarks
 * SvelteKit generates its `$app/*` modules from its own Vite plugin, and `vitest.config.ts` compiles
 * components with the plain Svelte plugin instead, so under test there is no `$app/state` to import.
 * The config maps that one specifier here, which is what lets a component read the page the way the
 * app does (`page.url`) and still be mounted by `@testing-library/svelte` — the header brand, the
 * Compare button, and the hub and error routes all do.
 *
 * The {@link page} object is the page a browser visit to jsdom's current address would produce: each
 * read of a property reads `window.location` (or the status and error a test set) at that moment. A test chooses the page by navigating
 * jsdom (`window.history.replaceState(null, '', '/wine')`) before it renders, as a visitor would by
 * opening that address; an error route's status and error are set with {@link showTestPageError}.
 * Only `page` is provided, because it is the only state the app reads; a component importing another
 * fails its test at import, loudly, rather than reading a stand-in nobody wrote.
 *
 * @packageDocumentation
 */

import type { Page } from '$app/state';

/** The status and error of the page, as SvelteKit reports them on an error route. */
interface TestPageOutcome {
	/** The error SvelteKit hands its error page, or `null` on a page that rendered. */
	readonly error: App.Error | null;
	/** The HTTP status of the response. */
	readonly status: number;
}

/** A page that rendered: status 200, no error. */
const RENDERED_PAGE: TestPageOutcome = { error: null, status: 200 };

/** What the page reports for its status and error. */
let pageOutcome: TestPageOutcome = RENDERED_PAGE;

/**
 * Make the page an error route's: the next read sees this status and error.
 *
 * @param status - The HTTP status SvelteKit would render the error page with, e.g. `404`.
 * @param message - The error's message, as SvelteKit's `error(status, message)` would set it.
 */
export function showTestPageError(status: number, message: string): void {
	pageOutcome = { error: { message, status }, status };
}

/** Make the page a rendered one again (status 200, no error). Call it after a test that set an error. */
export function resetTestPage(): void {
	pageOutcome = RENDERED_PAGE;
}

/**
 * SvelteKit's `page` state, reporting the page jsdom is on.
 *
 * @remarks
 * Each property is read when the component reads it, so a test that navigates jsdom before it renders
 * gets that page. SvelteKit's own `page` is reactive; nothing here needs to be, because a test that
 * wants a different page renders the component again after navigating.
 */
export const page: Page = {
	data: {},
	get error() {
		return pageOutcome.error;
	},
	form: null,
	params: {},
	route: { id: null },
	// No shallow navigation happens under test.
	shallow: null,
	state: {},
	get status() {
		return pageOutcome.status;
	},
	get url() {
		// SvelteKit brands the pathname as one of the app's resolved paths; jsdom's is a plain string.
		return new URL(window.location.href) as Page['url'];
	},
};
