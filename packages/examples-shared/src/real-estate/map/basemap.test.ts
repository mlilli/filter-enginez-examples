/**
 * Test for `basemapTileUrl`: CARTO's tile template, with the basemap key when there is one.
 *
 * @packageDocumentation
 */

import { describe, expect, it } from 'vitest';

import { basemapTileUrl } from './basemap.js';

describe('basemapTileUrl', () => {
	it('requests CARTO’s dark matter tiles, with Leaflet’s subdomain, zoom, tile and retina placeholders', () => {
		expect(basemapTileUrl('')).toBe('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png');
	});

	it('adds the key, without which CARTO answers every tile with its placeholder', () => {
		expect(basemapTileUrl('abc_123.x-y')).toBe('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=abc_123.x-y');
	});

	it('encodes the key, so it cannot end the query or add a parameter', () => {
		expect(basemapTileUrl('a&b=c')).toBe('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=a%26b%3Dc');
	});
});
