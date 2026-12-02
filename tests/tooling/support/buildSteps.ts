/**
 * A build's steps up to its corpus strip, with the prerender steps that follow the strip set aside.
 *
 * @remarks
 * Each demo app's build ends with the corpus strip and then the prerender step
 * (`scripts/prerender-routes.mjs`, `prerenderRoutes.test.ts` holds it); the documentation site's ends with
 * the strip, then the build of its build-time render and the step that writes it
 * (`scripts/prerender-docs.mjs`, `prerenderDocs.test.ts` holds them). Those read the finished, stripped
 * build and write only HTML, so every ordering the other suites check is among the steps before them.
 *
 * @packageDocumentation
 */

/** The demo apps' prerender step. */
const PRERENDER_ROUTES_STEP = 'node ../../scripts/prerender-routes.mjs';

/** The documentation site's two: the build of its build-time render, then the step that writes it. */
const PRERENDER_DOCS_STEPS = ['vite build --ssr ', 'node ../../scripts/prerender-docs.mjs'] as const;

/**
 * A build's steps without the prerender steps that end it.
 *
 * @param steps - The build script's `&&` steps, trimmed.
 * @returns The steps before the prerender steps; all of them when the build prerenders nothing.
 */
export function stepsBeforePrerender(steps: readonly string[]): readonly string[] {
	if (steps.at(-1)?.startsWith(PRERENDER_ROUTES_STEP) === true) {
		return steps.slice(0, -1);
	}
	if (steps.at(-2)?.startsWith(PRERENDER_DOCS_STEPS[0]) === true && steps.at(-1)?.startsWith(PRERENDER_DOCS_STEPS[1]) === true) {
		return steps.slice(0, -2);
	}

	return steps;
}
