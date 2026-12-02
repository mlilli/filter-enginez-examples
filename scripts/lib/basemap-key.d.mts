/**
 * Types for `basemap-key.mjs`, which the apps' `vite.config.ts` files and `tests/tooling` import.
 *
 * @packageDocumentation
 */

export const BASEMAP_KEY_VARIABLE: 'CARTO_BASEMAP_KEY';
export const BASEMAP_KEY_GLOBAL: '__CARTO_BASEMAP_KEY__';
export function basemapKey(environment?: Readonly<Record<string, string | undefined>>, root?: string): string;
export function basemapKeyDefine(environment?: Readonly<Record<string, string | undefined>>, root?: string): Record<string, string>;
