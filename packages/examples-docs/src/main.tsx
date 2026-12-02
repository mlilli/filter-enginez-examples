/**
 * Standalone documentation site — React entry point. Mounts `<App />` into `#root` from `index.html`.
 *
 * @remarks
 * Vite + React 19 + StrictMode, matching the React apps' entry shape. `app.css` (brand tokens +
 * `ui-styles`) is imported first so the CSS custom properties the docs read are defined before the
 * tree renders.
 *
 * Most pages arrive prerendered: the build rendered the page into `#root` (`./prerender.tsx`,
 * `scripts/prerender-docs.mjs`), so it shows before this script runs. There the entry adopts that markup
 * (`hydrateRoot`) rather than drawing the page again: React attaches to the elements already on screen,
 * so nothing is redrawn, and while a page's code is still arriving React keeps the prerendered page up
 * rather than showing the docs loading screen. The not-found page, whose root is empty, is rendered from
 * scratch.
 *
 * @packageDocumentation
 */

import './app.css';

import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';

import { App } from './App.js';

const rootElement = document.getElementById('root');

if (rootElement === null) {
	throw new Error('main.tsx: #root element not found in index.html');
}

const app = (
	<StrictMode>
		<App />
	</StrictMode>
);

if (rootElement.hasChildNodes()) {
	hydrateRoot(rootElement, app);
} else {
	createRoot(rootElement).render(app);
}
