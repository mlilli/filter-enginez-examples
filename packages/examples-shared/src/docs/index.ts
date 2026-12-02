/**
 * `@filter-enginez/examples-shared/docs` — the shared documentation-site slice.
 *
 * @remarks
 * A data-driven docs section (shell + rule/algorithm pages + playground + API reference) mounted as a
 * `/docs` layout route in each React app, and at the root of the standalone documentation site
 * ({@link docsRouteAt}), so the docs are part of the same site as the dataset demos. All content lives
 * in `./content/*`; the pages are pure templates. The documentation site also renders them at build
 * time, in Node, so nothing here reads a browser global while rendering (`../compare/currentLocation.ts`).
 *
 * ### One route object, and nothing that would load the pages
 *
 * The barrel exports {@link docsRouteAt} and the content types, and deliberately not the pages, the
 * layout or the content catalogs. The route loads each of those on demand (see `docsRoutes.tsx`),
 * but only if nothing on an app's startup graph imports them statically: a re-export here is a static
 * import of the page module by every app that imports `docsRouteAt`, and the bundler has to keep a
 * static import of a module that may have side effects, so every docs page would be fetched by every
 * app at startup. Code inside this slice imports the page files directly.
 *
 * @packageDocumentation
 */

export type { AlgorithmDoc, CodeExample, RuleDoc, RuleFigureSpec, RuleGroup } from './content/types.js';
export { docsHostedPageMeta } from './docsHostedPageMeta.js';
export { docsRouteAt } from './docsRoutes.js';
