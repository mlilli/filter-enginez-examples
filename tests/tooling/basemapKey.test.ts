/**
 * Every app that draws the real-estate radius map requests its tiles with the CARTO basemap key.
 *
 * @remarks
 * CARTO answers a basemap request without a key with a placeholder tile reading "API KEY REQUIRED",
 * which no build, type check or unit test notices: the map draws, and draws the placeholder. So this
 * suite holds the whole path the key takes:
 *
 * - **Where it is read** (`scripts/lib/basemap-key.mjs`): the environment, else the repository's
 *   `.env.local`.
 * - **Every app with a real-estate route defines it**, read from the verticals registry: the Vite apps
 *   in their `define`, Angular by building and serving through `scripts/ng.mjs`.
 * - **The deploy job has it**: CI passes the repository variable to every deploy and refuses to build
 *   without it, and turbo passes it to builds and counts it in their cache key.
 *
 * @packageDocumentation
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { BASEMAP_KEY_GLOBAL, BASEMAP_KEY_VARIABLE, basemapKey, basemapKeyDefine } from '../../scripts/lib/basemap-key.mjs';
import { loadVerticalRoutes } from '../../scripts/lib/prerender-shells.mjs';
import { HOST_PACKAGES } from '../../scripts/lib/route-shells.mjs';
import { REPO_ROOT } from './support/repoFiles.js';

/** The apps with a real-estate route, which draws the radius map, from the verticals registry. */
const MAP_APPS = (await loadVerticalRoutes()).filter(({ routes }) => routes.includes('/real-estate')).map(({ id }) => id);

/** Scratch repository roots, removed after each test. */
const roots: string[] = [];

/**
 * A scratch repository root holding an `.env.local`, or none.
 *
 * @param envLocal - The file's text, or `undefined` for no file.
 * @returns The root.
 */
function rootWith(envLocal?: string): string {
	const root = mkdtempSync(join(tmpdir(), 'basemap-key-'));

	roots.push(root);
	if (envLocal !== undefined) {
		writeFileSync(join(root, '.env.local'), envLocal);
	}

	return root;
}

afterEach(() => {
	for (const root of roots.splice(0)) {
		rmSync(root, { force: true, recursive: true });
	}
});

/**
 * A repository file, as text.
 *
 * @param path - Its path from the repository root.
 * @returns Its text.
 */
function repoFile(path: string): string {
	return readFileSync(join(REPO_ROOT, path), 'utf8');
}

describe('basemapKey', () => {
	it('reads the environment first, an empty value included', () => {
		const root = rootWith(`${BASEMAP_KEY_VARIABLE}=from-file\n`);

		expect(basemapKey({ [BASEMAP_KEY_VARIABLE]: 'from-env' }, root)).toBe('from-env');
		expect(basemapKey({ [BASEMAP_KEY_VARIABLE]: '' }, root)).toBe('');
	});

	it('reads the repository’s .env.local otherwise, quoted or not, around other entries', () => {
		expect(basemapKey({}, rootWith(`OTHER=1\n${BASEMAP_KEY_VARIABLE}=abc_123\n`))).toBe('abc_123');
		expect(basemapKey({}, rootWith(`  ${BASEMAP_KEY_VARIABLE} = "abc.123"  \n`))).toBe('abc.123');
		expect(basemapKey({}, rootWith(`${BASEMAP_KEY_VARIABLE}='abc-123'`))).toBe('abc-123');
	});

	it('is empty with neither', () => {
		expect(basemapKey({}, rootWith())).toBe('');
		expect(basemapKey({}, rootWith('OTHER=1\n'))).toBe('');
	});

	it('refuses anything a key does not hold, since it is written into code and into a URL', () => {
		expect(() => basemapKey({ [BASEMAP_KEY_VARIABLE]: 'abc"; alert(1)' }, rootWith())).toThrow(/characters/u);
		expect(() => basemapKey({}, rootWith(`${BASEMAP_KEY_VARIABLE}=a b\n`))).toThrow(/characters/u);
	});

	it('defines the global as a string literal', () => {
		expect(basemapKeyDefine({ [BASEMAP_KEY_VARIABLE]: 'abc' }, rootWith())).toEqual({ [BASEMAP_KEY_GLOBAL]: '"abc"' });
		expect(basemapKeyDefine({}, rootWith())).toEqual({ [BASEMAP_KEY_GLOBAL]: '""' });
	});
});

describe('every app that draws the radius map defines the key', () => {
	it('finds the apps, so the cases below are not vacuous', () => {
		expect(MAP_APPS).toEqual(expect.arrayContaining(['angular', 'react-plain', 'react-rtk', 'sveltekit', 'sveltekit3', 'vanilla', 'vue']));
	});

	it.each(MAP_APPS.filter((id) => id !== 'angular'))(
		'%s: its vite.config.ts defines it',
		(id) => {
			const config = repoFile(`packages/${HOST_PACKAGES[id]}/vite.config.ts`);

			expect(config).toContain("import { basemapKeyDefine } from '../../scripts/lib/basemap-key.mjs';");
			expect(config).toMatch(/\.\.\.basemapKeyDefine\(\),|define: basemapKeyDefine\(\),/u);
		},
	);

	it('angular: it builds, serves and previews through scripts/ng.mjs, which defines it', () => {
		const { scripts } = JSON.parse(repoFile('packages/examples-angular/package.json')) as { scripts: Record<string, string> };

		expect(scripts['dev']).toBe('node ../../scripts/ng.mjs serve');
		expect(scripts['build']?.startsWith('node ../../scripts/ng.mjs build && ')).toBe(true);
		expect(scripts['preview']).toBe('node ../../scripts/ng.mjs serve --configuration production');
		expect(Object.values(scripts).filter((script) => /(?:^|&& )ng (?:build|serve)\b/u.test(script))).toEqual([]);
		expect(repoFile('scripts/ng.mjs')).toContain("['--define', `${name}=${value}`]");
	});
});

describe('the deploy job has the key', () => {
	const ci = repoFile('.github/workflows/ci.yml');

	it('passes the repository variable to every deploy, and refuses to build without it', () => {
		const deploy = ci.slice(ci.indexOf('\n  deploy:'));

		expect(deploy).toContain(`      ${BASEMAP_KEY_VARIABLE}: \${{ vars.${BASEMAP_KEY_VARIABLE} }}`);

		const refusal = deploy.indexOf('- name: Refuse to build without the basemap key');

		expect(refusal).toBeGreaterThan(-1);
		expect(deploy.slice(refusal, deploy.indexOf('- name: Build for production'))).toContain(`if [ -z "$${BASEMAP_KEY_VARIABLE}" ]; then`);
	});

	it('turbo passes it to builds, counting it in their cache key, and to every other task', () => {
		const turbo = JSON.parse(repoFile('turbo.json')) as { globalPassThroughEnv: string[]; tasks: { build: { env: string[] } } };

		expect(turbo.tasks.build.env).toContain(BASEMAP_KEY_VARIABLE);
		expect(turbo.globalPassThroughEnv).toContain(BASEMAP_KEY_VARIABLE);
	});
});
