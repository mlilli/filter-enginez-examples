/**
 * The radius map's basemap: CARTO's "dark matter" tiles, requested with the site's basemap key.
 *
 * @remarks
 * Pure, so it is tested here; `createRadiusMapController.ts` is the Leaflet glue that hands the URL to
 * `tileLayer`, with the key each app's build defines.
 *
 * @packageDocumentation
 */

/**
 * CARTO's "dark matter" basemap — OpenStreetMap data, rendered dark.
 *
 * @remarks
 * **The map is part of the product, not a window cut into it.** Standard OSM raster tiles are a
 * bright, high-saturation, print-derived style: dropping them into a dark panel puts a glowing white
 * rectangle in the middle of the filter sidebar, which breaks the surface far more than any single
 * component could. This is the same data, rendered on a near-black ground with desaturated roads —
 * so the cyan radius circle is the brightest thing in the frame, which is what the dual-accent
 * contract wants (cyan = the data being filtered).
 *
 * CARTO serves it only to a request that carries a basemap key ({@link basemapTileUrl}); any other gets a
 * placeholder tile reading "API KEY REQUIRED". The `{r}` placeholder is Leaflet's retina hook,
 * resolved to `@2x` on high-DPI displays when `detectRetina` is on.
 *
 * The rejected alternative was a CSS `filter: invert(1) hue-rotate(180deg)` over the standard tiles.
 * It needs no provider change and looks it: inverting a photograph of a map turns vegetation purple
 * and water sickly, and it inverts the LABELS too, so text ends up light-on-dark by accident rather
 * than by design. A basemap that was drawn dark is not the same thing as a light one turned inside
 * out.
 */
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';

/**
 * The tile URL template, with the basemap key when there is one.
 *
 * @remarks
 * The key is CARTO's free basemap key, restricted in CARTO to the domains allowed to use it; it is not a
 * secret, since every tile request carries it. Without one, CARTO answers each tile with its "API KEY
 * REQUIRED" placeholder, so a build without a key draws that, and the deploy job refuses to build one.
 *
 * @param key - The key, or `''`.
 * @returns The template for Leaflet's `tileLayer`.
 */
export function basemapTileUrl(key: string): string {
	return key === '' ? TILE_URL : `${TILE_URL}?key=${encodeURIComponent(key)}`;
}
