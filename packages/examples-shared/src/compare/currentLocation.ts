/**
 * The page's location, for a component that links across origins, read the same way in the browser and
 * in a build-time render.
 *
 * @remarks
 * The cross-origin links (`siteUrl` and the rest in `./origins.ts`) are decided by the current
 * location: a loopback host links to the local servers, any other host to the deployed sites. The
 * documentation site renders its pages at build time, in Node, where there is no `window`, and the
 * browser then adopts that markup (`hydrateRoot`) rather than drawing it again, which it can only do if
 * its first render matches the build's. So a component reads the location through
 * {@link useCurrentLocation}: a build-time render, and the browser's adoption of it, read
 * {@link DEPLOYED_LOCATION}; every render after that, and every render in an app that does not adopt
 * prerendered markup, reads `window.location`. Deployed, the two give the same links, so adopting the
 * page changes nothing; on a local server the links switch to the local servers once the page is
 * adopted.
 *
 * @packageDocumentation
 */

import { useSyncExternalStore } from 'react';

import { SITE } from '../verticals/verticals.js';
import { type CompareLocation } from './origins.js';

/** The location a build-time render assumes: the deployed landing site's, which links to the deployed sites. */
export const DEPLOYED_LOCATION: CompareLocation = Object.freeze({
	hostname: new URL(SITE.productionOrigin).hostname,
	origin: SITE.productionOrigin,
});

/**
 * Subscribe to location changes: there are none that matter, since only `hostname` and `origin` are
 * read and neither changes within a page's life.
 *
 * @returns An unsubscribe that does nothing.
 */
function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * The browser's location.
 *
 * @returns `window.location`.
 */
function browserLocation(): CompareLocation {
	return window.location;
}

/**
 * The location a build-time render, and the browser's adoption of it, reads.
 *
 * @returns {@link DEPLOYED_LOCATION}.
 */
function deployedLocation(): CompareLocation {
	return DEPLOYED_LOCATION;
}

/**
 * The page's location: {@link DEPLOYED_LOCATION} in a build-time render and while the browser adopts it,
 * `window.location` otherwise.
 *
 * @returns The location, for the functions in `./origins.ts`.
 */
export function useCurrentLocation(): CompareLocation {
	return useSyncExternalStore(subscribeToNothing, browserLocation, deployedLocation);
}
