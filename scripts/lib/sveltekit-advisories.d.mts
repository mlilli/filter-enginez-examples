/**
 * Types for `sveltekit-advisories.mjs`, which `scripts/recheck-accepted-advisories.mjs` and `tests/tooling` import.
 *
 * @packageDocumentation
 */

/** A check's result, as the recheck reports it. */
export interface Outcome {
	readonly action: string;
	readonly detail: string;
	readonly holds: boolean;
}

/** A release and the GHSA IDs whose range covers it. */
export interface Release {
	readonly version: string;
	readonly advisories: readonly string[];
}

/** The newest releases on the app's SvelteKit major. */
export interface KitLine {
	/** The newest release past the quarantine. */
	readonly installable: Release;
	readonly major: number;
	/** A later release still inside the quarantine, when there is one. */
	readonly newest: Release | undefined;
}

export const BULK_ADVISORY_URL: 'https://registry.npmjs.org/-/npm/v1/security/advisories/bulk';
export function sourcesMatching(root: string, pattern: RegExp): { matching: string[]; read: number };
export function remoteFunctionsUnused(root: string): Outcome;
export function advisoriesAgainst(name: string, version: string, fetcher?: typeof fetch): Promise<string[]>;
export function readKitLine(root: string, quarantineMs: number, options?: { fetcher?: typeof fetch; now?: number }): Promise<KitLine>;
export function fixUnreleased(line: KitLine, ghsa: string, feature: Outcome): Outcome;
