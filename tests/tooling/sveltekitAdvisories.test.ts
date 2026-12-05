/**
 * The four accepted SvelteKit advisories fail their recheck the day a premise stops holding.
 *
 * @remarks
 * `scripts/lib/sveltekit-advisories.mjs` holds what they rest on: that `examples-sveltekit` avoids the
 * vulnerable feature, and that no fix has reached its SvelteKit major. Dismissed on GitHub, these alerts get
 * no Dependabot pull request, so the second premise is the only thing that would notice a fix released on
 * SvelteKit 2. The weekly recheck runs it against the registry; this suite runs it against a scratch app and
 * a stand-in registry.
 *
 * @packageDocumentation
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
	advisoriesAgainst,
	BULK_ADVISORY_URL,
	fixUnreleased,
	type KitLine,
	type Outcome,
	readKitLine,
	remoteFunctionsUnused,
	sourcesMatching,
} from '../../scripts/lib/sveltekit-advisories.mjs';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-04T12:00:00Z');
const QUARANTINE = 7 * DAY;

/** Scratch repository roots, removed after each test. */
const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) {
		rmSync(root, { force: true, recursive: true });
	}
});

/**
 * A scratch repository root holding an `examples-sveltekit` with these files.
 *
 * @param files - Paths relative to the app, and their text. `package.json` and `svelte.config.js` default.
 * @returns The root.
 */
function scratchApp(files: Readonly<Record<string, string>>): string {
	const root = mkdtempSync(join(tmpdir(), 'sveltekit-advisories-'));
	const app = join(root, 'packages/examples-sveltekit');
	const all: Record<string, string> = {
		'package.json': JSON.stringify({ devDependencies: { '@sveltejs/kit': '^2.70.4' } }),
		'svelte.config.js': 'export default { kit: {} };\n',
		...files,
	};

	roots.push(root);
	mkdirSync(join(app, 'src'), { recursive: true });
	for (const [path, text] of Object.entries(all)) {
		mkdirSync(join(app, path, '..'), { recursive: true });
		writeFileSync(join(app, path), text);
	}

	return root;
}

/**
 * A stand-in for the registry: the SvelteKit document, and the advisories against each version.
 *
 * @param published - Each version, and how many days before {@link NOW} it was published.
 * @param against - Each version, and the GHSA IDs whose range covers it.
 * @param asked - Collects the versions the advisory endpoint was asked about.
 * @returns The fetch.
 */
function registry(
	published: Readonly<Record<string, number>>,
	against: Readonly<Record<string, readonly string[]>>,
	asked: string[] = [],
): typeof fetch {
	return async (input, init) => {
		if (input === BULK_ADVISORY_URL) {
			const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, string[]>;
			const version = body['@sveltejs/kit']?.[0] ?? '';

			asked.push(version);

			return Promise.resolve(Response.json({
				'@sveltejs/kit': (against[version] ?? []).map((ghsa) => ({ url: `https://github.com/advisories/${ghsa}` })),
			}));
		}

		return Promise.resolve(Response.json({
			time: Object.fromEntries(Object.entries(published).map(([version, days]) => [version, new Date(NOW - days * DAY).toISOString()])),
			versions: Object.fromEntries(Object.keys(published).map((version) => [version, {}])),
		}));
	};
}

const HOLDS: Outcome = { action: 'feature action', detail: 'feature detail', holds: true };

describe('fixUnreleased: an acceptance fails once a fix reaches the app\'s major', () => {
	const line = (installable: readonly string[], newest?: readonly string[]): KitLine => ({
		installable: { advisories: installable, version: '2.70.4' },
		major: 2,
		newest: newest === undefined ? undefined : { advisories: newest, version: '2.71.0' },
	});

	it('holds while the newest release past the quarantine is in the advisory\'s range', () => {
		expect(fixUnreleased(line(['GHSA-3r8g-jcqq-3p5j']), 'GHSA-3r8g-jcqq-3p5j', HOLDS)).toStrictEqual({
			action: '',
			detail: 'feature detail; newest kit 2.x past the quarantine, 2.70.4, is in its range',
			holds: true,
		});
	});

	it('fails once that release is outside the range, naming the version to move to', () => {
		const outcome = fixUnreleased(line([]), 'GHSA-3r8g-jcqq-3p5j', HOLDS);

		expect(outcome.holds).toBe(false);
		expect(outcome.detail).toContain('2.70.4, is OUT OF its range');
		expect(outcome.action).toBe(
			'@sveltejs/kit 2.70.4 is past the quarantine and outside this advisory\'s range (fixed on the 2.x line, or the '
				+ 'advisory was withdrawn): move examples-sveltekit to it and retire this acceptance',
		);
	});

	it('reports a fix still inside the quarantine, and fails nothing yet', () => {
		const outcome = fixUnreleased(line(['GHSA-3r8g-jcqq-3p5j'], []), 'GHSA-3r8g-jcqq-3p5j', HOLDS);

		expect(outcome.holds).toBe(true);
		expect(outcome.detail).toContain('; 2.71.0, inside the quarantine, is OUT OF its range');
	});

	it('fails with the feature check, and gives both actions when both fail', () => {
		const feature: Outcome = { action: 'feature action', detail: 'feature detail', holds: false };

		expect(fixUnreleased(line(['GHSA-3r8g-jcqq-3p5j'], ['GHSA-3r8g-jcqq-3p5j']), 'GHSA-3r8g-jcqq-3p5j', feature)).toMatchObject({
			action: 'feature action',
			holds: false,
		});
		expect(fixUnreleased(line([]), 'GHSA-3r8g-jcqq-3p5j', feature).action).toMatch(/^feature action\. Also: @sveltejs\/kit 2\.70\.4 /u);
	});
});

describe('readKitLine: the newest releases on the app\'s major', () => {
	it('reads the major from the app, skips prereleases and other majors, and splits off the quarantine', async () => {
		const asked: string[] = [];
		const fetcher = registry(
			{ '2.70.3': 40, '2.70.4': 20, '2.71.0': 2, '2.72.0-next.1': 1, '3.4.1': 10 },
			{ '2.70.4': ['GHSA-3r8g-jcqq-3p5j'], '2.71.0': [] },
			asked,
		);

		expect(await readKitLine(scratchApp({}), QUARANTINE, { fetcher, now: NOW })).toStrictEqual({
			installable: { advisories: ['GHSA-3r8g-jcqq-3p5j'], version: '2.70.4' },
			major: 2,
			newest: { advisories: [], version: '2.71.0' },
		});
		expect(asked).toStrictEqual(['2.70.4', '2.71.0']);
	});

	it('asks once when the newest release is past the quarantine', async () => {
		const asked: string[] = [];
		const line = await readKitLine(scratchApp({}), QUARANTINE, {
			fetcher: registry({ '2.70.4': 20, '2.9.0': 30 }, {}, asked),
			now: NOW,
		});

		expect(line).toMatchObject({ installable: { version: '2.70.4' }, newest: undefined });
		expect(asked).toStrictEqual(['2.70.4']);
	});

	it('refuses an app that declares no SvelteKit, a failed registry, and a major with nothing installable', async () => {
		const fetcher = registry({ '2.71.0': 2 }, {});

		await expect(readKitLine(scratchApp({ 'package.json': '{}' }), QUARANTINE, { fetcher, now: NOW })).rejects.toThrow(
			'examples-sveltekit declares no @sveltejs/kit major (none)',
		);
		await expect(readKitLine(scratchApp({}), QUARANTINE, {
			fetcher: async () => Promise.resolve(new Response('', { status: 503 })),
			now: NOW,
		})).rejects.toThrow('registry returned 503 for @sveltejs/kit');
		await expect(readKitLine(scratchApp({}), QUARANTINE, { fetcher, now: NOW })).rejects.toThrow(
			'the registry lists no @sveltejs/kit 2.x release past the quarantine',
		);
	});
});

describe('advisoriesAgainst: the advisories whose range covers one version', () => {
	it('asks the bulk endpoint about that version and reads the GHSA IDs', async () => {
		const fetcher: typeof fetch = async (input, init) => {
			expect(input).toBe(BULK_ADVISORY_URL);
			expect(init).toMatchObject({ body: '{"@sveltejs/kit":["2.70.4"]}', method: 'POST' });

			return Promise.resolve(Response.json({ '@sveltejs/kit': [{ url: 'https://github.com/advisories/GHSA-6cf5-gc4q-fm3x' }] }));
		};

		expect(await advisoriesAgainst('@sveltejs/kit', '2.70.4', fetcher)).toStrictEqual(['GHSA-6cf5-gc4q-fm3x']);
		expect(await advisoriesAgainst('@sveltejs/kit', '2.70.4', async () => Promise.resolve(Response.json({})))).toStrictEqual([]);
	});

	it('refuses a failed request, and an advisory it cannot match to a GHSA ID', async () => {
		await expect(advisoriesAgainst('@sveltejs/kit', '2.70.4', async () => Promise.resolve(new Response('', { status: 500 })))).rejects.toThrow(
			'the advisory endpoint returned 500 for @sveltejs/kit@2.70.4',
		);
		await expect(advisoriesAgainst('@sveltejs/kit', '2.70.4', async () => Promise.resolve(Response.json({ '@sveltejs/kit': [{}] })))).rejects.toThrow(
			'an advisory against @sveltejs/kit@2.70.4 names no GHSA ID: no url',
		);
	});
});

describe('the feature checks read the app\'s sources', () => {
	it('find a pattern in the app\'s sources, counting the files read', () => {
		const root = scratchApp({ 'src/lib/a.ts': 'export {};', 'src/routes/+page.svelte': '<form use:enhance></form>' });

		expect(sourcesMatching(root, /use:enhance/u)).toStrictEqual({ matching: ['src/routes/+page.svelte'], read: 2 });
	});

	it('hold while the app uses no remote functions', () => {
		expect(remoteFunctionsUnused(scratchApp({ 'src/lib/a.ts': 'export {};' }))).toMatchObject({ holds: true });
	});

	it('fail on a remote module, an import of $app/server, or the remoteFunctions flag', () => {
		const outcome = remoteFunctionsUnused(scratchApp({
			'src/lib/data.remote.ts': 'export {};',
			'src/routes/+page.ts': 'import { query } from \'$app/server\';',
			'svelte.config.js': 'export default { kit: { experimental: { remoteFunctions: true } } };',
		}));

		expect(outcome.holds).toBe(false);
		expect(outcome.detail).toBe(
			'remote functions in 2 examples-sveltekit files and svelte.config.js: src/lib/data.remote.ts is a remote module, '
				+ 'src/routes/+page.ts imports $app/server, svelte.config.js sets remoteFunctions',
		);
		expect(outcome.action).toContain('move to kit 3.1.1 or later');
	});

	it('fail rather than pass when the scan reads no file', () => {
		expect(remoteFunctionsUnused(scratchApp({}))).toMatchObject({
			action: 'no examples-sveltekit source file was read — fix the scan before trusting this premise',
			holds: false,
		});
	});
});
