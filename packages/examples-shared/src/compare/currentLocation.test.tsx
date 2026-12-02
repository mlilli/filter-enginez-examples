/**
 * Test for `useCurrentLocation`: the deployed location in a build-time render and while the browser
 * adopts it, the browser's own afterwards.
 *
 * @packageDocumentation
 */

import { act, cleanup, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import { SITE } from '../verticals/verticals.js';
import { DEPLOYED_LOCATION, useCurrentLocation } from './currentLocation.js';
import { howItWorksUrl } from './origins.js';

// No `globals: true`, so Testing Library registers no auto-cleanup.
afterEach(cleanup);

/**
 * A link to the landing site's how-it-works page, from the current location.
 *
 * @returns The link.
 */
const HowItWorksLink = (): React.ReactElement => <a href={howItWorksUrl(useCurrentLocation())}>how it works</a>;

describe('DEPLOYED_LOCATION', () => {
	it('is the deployed landing site, which links to the deployed sites', () => {
		expect(DEPLOYED_LOCATION.origin).toBe(SITE.productionOrigin);
		expect(howItWorksUrl(DEPLOYED_LOCATION)).toBe(`${SITE.productionOrigin}/how-it-works`);
	});
});

describe('useCurrentLocation', () => {
	it('reads the browser’s location in a render of its own', () => {
		render(<HowItWorksLink />);

		// jsdom serves the page from localhost, where the links lead to the local servers.
		expect(screen.getByRole('link').getAttribute('href')).toBe(howItWorksUrl(window.location));
		expect(screen.getByRole('link').getAttribute('href')).not.toBe(howItWorksUrl(DEPLOYED_LOCATION));
	});

	it('reads the deployed location in a build-time render', () => {
		expect(renderToString(<HowItWorksLink />)).toContain(`href="${howItWorksUrl(DEPLOYED_LOCATION)}"`);
	});

	it('adopts a build-time render as it is, then follows the browser’s location', async () => {
		const container = document.createElement('div');

		container.innerHTML = renderToString(<HowItWorksLink />);
		document.body.append(container);

		const link = container.querySelector('a');
		const root = await act(async () => Promise.resolve(hydrateRoot(container, <HowItWorksLink />)));

		// The same element, adopted rather than replaced, now leading where this location's links lead.
		expect(container.querySelector('a')).toBe(link);
		expect(link?.getAttribute('href')).toBe(howItWorksUrl(window.location));

		act(() => {
			root.unmount();
		});
		container.remove();
	});
});
