/**
 * The Cloudflare deployment, held together: every site's deployment config, the hosts the apps link to,
 * the landing page's sitemap and links, and the deploy job that ships them.
 *
 * @remarks
 * A package is deployed if and only if it carries a `wrangler.jsonc` or a `cloudflare.config.ts`;
 * `scripts/lib/deploy-targets.mjs` lists them, both in Wrangler's field names, and the deploy job's
 * matrix is that list. Every assertion here starts from it (or from the verticals registry it must
 * agree with) rather than from a list written in this file, so a new site is checked the day its
 * config appears.
 *
 * What would otherwise fail silently, and where:
 *
 * - **A cross-app link to a host nothing serves.** The comparison page links each vertical to its
 *   registry `productionOrigin`; the Worker is served on the config's custom domain. Nothing at build time
 *   compares the two, and a typo surfaces as a dead link in production only.
 * - **A deploy of the wrong directory.** Wrangler uploads whatever `assets.directory` names. Pointed
 *   at a stale or partial directory, the deploy succeeds; pointed outside what the build strips, the
 *   local-only wine corpus could ship.
 * - **A public address nobody chose.** `workers_dev` and preview URLs default ON for a Worker without
 *   routes, and each is a second, unlisted copy of the site.
 * - **A sitemap or landing page that forgets a site,** or lists one that is not deployed — or lists a
 *   page on the apex that the site's build does not produce — or a host whose `robots.txt` does not
 *   name the sitemap.
 * - **An app's `/about` or `/compare` that stops answering.** "How the engine works" and the comparison
 *   page are each one page on the apex, and a link to any app's `/about` or `/compare` must land there —
 *   the latter with its query string, which carries the filter state the link was made to share.
 *
 * Read as TEXT where the subject is a file humans edit; the registry is parsed rather than imported,
 * because this project resolves no workspace packages (see `devServerPorts.test.ts`).
 *
 * @packageDocumentation
 */

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import {
	BUILD_OUTPUT_ASSETS_DIRECTORY,
	CLOUDFLARE_CONFIG_FILE,
	type DeployTarget,
	listDeployTargets,
	parseJsonc,
	readCloudflareConfig,
} from '../../scripts/lib/deploy-targets.mjs';
import { stepsBeforePrerender } from './support/buildSteps.js';
import { workerRunsFirstFor } from './support/workersRouting.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** The registrable domain every site lives under. */
const APEX_HOST = 'filterenginez.com';

/** The landing page's package directory, the one target served at the apex. */
const SITE_PACKAGE = 'site';

/** The Worker entry examples-server provides for the apps whose dev servers proxy `/api`. */
const API_WORKER_ENTRY = '../examples-server/src/cloudflareWorker.ts';

/** The Worker entry of the single-page apps with no `/api`: it answers `/.well-known/*` alone. */
const STATIC_WORKER_ENTRY = '../examples-server/src/staticAssetsWorker.ts';

/** The build step every corpus-linked app ends with (see `buildsStripLocalCorpus.test.ts`). */
const STRIP_COMMAND = 'node ../../scripts/strip-local-corpus.mjs';

/** Where every app's `/about` must send a visitor. */
const HOW_IT_WORKS_URL = `https://${APEX_HOST}/how-it-works`;

/** The `_redirects` rule each static-asset app carries for `/about`. */
const ABOUT_REDIRECT_RULE = `/about ${HOW_IT_WORKS_URL} 301`;

/** Where every app's `/compare` must send a visitor (with the request's query string). */
const COMPARE_URL = `https://${APEX_HOST}/compare`;

/**
 * The `_redirects` rules each static-asset app carries for `/compare`.
 *
 * @remarks
 * The destination has NO query string of its own, and that is what keeps the visitor's: Workers static
 * assets append the request's query to a destination that has none, and replace it when the
 * destination has one (verified under `wrangler dev`: `/compare?dataset=wine&f=…` answers
 * `Location: https://filterenginez.com/compare?dataset=wine&f=…`). The trailing-slash spelling gets its
 * own line, because a `_redirects` source matches its path exactly.
 */
const COMPARE_REDIRECT_RULES = [`/compare ${COMPARE_URL} 301`, `/compare/ ${COMPARE_URL} 301`];

const TARGETS = listDeployTargets();

/**
 * Read a repository file as text.
 *
 * @param path - Path relative to the repository root.
 * @returns The contents.
 */
function readRepoFile(path: string): string {
	return readFileSync(resolve(REPO_ROOT, path), 'utf8');
}

/**
 * Each vertical's id and production origin, parsed out of the registry source.
 *
 * @returns `id → productionOrigin`.
 */
function registryProductionOrigins(): ReadonlyMap<string, string> {
	const registry = readRepoFile('packages/examples-shared/src/verticals/verticals.ts');

	// `id` precedes `productionOrigin` inside each descriptor (the keys are sorted), and `[^}]*?` keeps
	// the match inside one object literal.
	return new Map(
		[...registry.matchAll(/id: '([a-z0-9-]+)',[^}]*?productionOrigin: '([^']+)'/gu)].map(([, id, origin]) => [id ?? '', origin ?? '']),
	);
}

/**
 * Whether a package is a SvelteKit app — either major: SvelteKit 2 reads `svelte.config.js`, SvelteKit 3
 * takes its configuration in `vite.config.ts`, so the dependency is what both have in common.
 *
 * @param packageDirectory - The package directory under `packages/`.
 * @returns `true` when the package depends on `@sveltejs/kit`.
 */
function isSvelteKit(packageDirectory: string): boolean {
	return svelteKitRange(packageDirectory) !== undefined;
}

/**
 * The `@sveltejs/kit` version range a package declares.
 *
 * @param packageDirectory - The package directory under `packages/`.
 * @returns The range, e.g. `^3.4.0`, or `undefined` when the package is not a SvelteKit app.
 */
function svelteKitRange(packageDirectory: string): string | undefined {
	const manifest = JSON.parse(readRepoFile(`packages/${packageDirectory}/package.json`)) as {
		readonly dependencies?: Readonly<Record<string, string>>;
		readonly devDependencies?: Readonly<Record<string, string>>;
	};

	return manifest.dependencies?.['@sveltejs/kit'] ?? manifest.devDependencies?.['@sveltejs/kit'];
}

/**
 * What a SvelteKit app's off-site `redirect(…)` call passes after its location: nothing on SvelteKit 2;
 * on SvelteKit 3, which refuses a redirect to another origin unless the call allows it, the landing
 * site's origin as the one it allows.
 *
 * @param packageDirectory - The package directory under `packages/`.
 * @returns The pattern source for the arguments after the location.
 */
function externalRedirectOption(packageDirectory: string): string {
	return isSvelteKit2(packageDirectory) ? '' : String.raw`, \{ external: \[resolveSiteOrigin\(url\)\] \}`;
}

/**
 * Whether a package is a SvelteKit 2 app, which builds for Workers with `adapter-cloudflare` 7.
 *
 * @param packageDirectory - The package directory under `packages/`.
 * @returns `true` when its `@sveltejs/kit` range is a 2.x one.
 */
function isSvelteKit2(packageDirectory: string): boolean {
	return /^\D*2\./u.test(svelteKitRange(packageDirectory) ?? '');
}

/**
 * Whether a package's dev server proxies `/api` to examples-server — Vite's `server.proxy`, or
 * Angular's `proxy.config.json`.
 *
 * @param packageDirectory - The package directory under `packages/`.
 * @returns `true` when the app calls a same-origin `/api` in development.
 */
function proxiesApi(packageDirectory: string): boolean {
	const viteConfig = `packages/${packageDirectory}/vite.config.ts`;
	const angularProxy = `packages/${packageDirectory}/proxy.config.json`;

	return (existsSync(resolve(REPO_ROOT, viteConfig)) && /^\s*'\/api': \{$/mu.test(readRepoFile(viteConfig)))
		|| (existsSync(resolve(REPO_ROOT, angularProxy)) && readRepoFile(angularProxy).includes('"/api"'));
}

/**
 * The output directories a package's `build` script strips the local corpus from, or `[]` when its
 * build has no strip step.
 *
 * @param packageDirectory - The package directory under `packages/`.
 * @returns Paths relative to the package, POSIX-normalized, without a leading `./`.
 */
function strippedDirectories(packageDirectory: string): readonly string[] {
	const manifest = JSON.parse(readRepoFile(`packages/${packageDirectory}/package.json`)) as {
		readonly scripts?: Readonly<Record<string, string>>;
	};
	const commands = (manifest.scripts?.['build'] ?? '').split('&&').map((command) => command.trim());
	// The prerender steps may follow the strip; they read the build and write only HTML (`support/buildSteps.ts`).
	const lastCommand = stepsBeforePrerender(commands).at(-1) ?? '';

	return lastCommand.startsWith(STRIP_COMMAND)
		? lastCommand.slice(STRIP_COMMAND.length).trim().split(/\s+/u).map((path) => posix.normalize(path))
		: [];
}

/**
 * The packages `link-wine-corpus.mjs` links the real wine corpus into.
 *
 * @returns Package directory names.
 */
function corpusLinkedPackages(): readonly string[] {
	const listBody = /const TARGET_DIRS = \[([\s\S]*?)\];/u.exec(readRepoFile('scripts/link-wine-corpus.mjs'))?.[1] ?? '';

	return [...listBody.matchAll(/'packages\/([^/']+)\/[^']+'/gu)].map((match) => match[1] ?? '');
}

/**
 * A target's `assets.directory`, relative to its package, POSIX-normalized, without a leading `./`.
 *
 * @param target - The deploy target.
 * @returns The directory.
 */
function packageRelativeAssets(target: DeployTarget): string {
	return posix.normalize(target.config.assets?.directory ?? '');
}

/**
 * The `deploy` job's block in `ci.yml`, from its key to the next job or the end of the file.
 *
 * @returns The block's text.
 */
function deployJobBlock(): string {
	return /^ {2}deploy:\n[\s\S]*?(?=^ {2}\S|(?![\s\S]))/mu.exec(readRepoFile('.github/workflows/ci.yml'))?.[0] ?? '';
}

/**
 * The site's pages other than the home page, as the Worker lists them (`PAGE_PATHS` in
 * `siteRequestHandler.ts`), read as text.
 *
 * @returns Canonical paths, e.g. `/how-it-works`.
 */
function sitePagePaths(): readonly string[] {
	const list = /export const PAGE_PATHS: readonly string\[\] = \[([^\]]*)\];/u.exec(readRepoFile('packages/site/src/siteRequestHandler.ts'))?.[1] ?? '';

	return [...list.matchAll(/'([^']+)'/gu)].map(([, path]) => path ?? '');
}

/**
 * The HTML entries the site's Vite build renders, other than `index.html` and `404.html`, as page
 * paths (`how-it-works.html` → `/how-it-works`).
 *
 * @returns Canonical paths.
 */
function siteBuiltPagePaths(): readonly string[] {
	const config = readRepoFile('packages/site/vite.config.ts');

	return [...config.matchAll(/new URL\('([a-z0-9-]+)\.html', import\.meta\.url\)/gu)]
		.map(([, name]) => name ?? '')
		.filter((name) => name !== 'index' && name !== '404')
		.map((name) => `/${name}`);
}

const PRODUCTION_ORIGINS = registryProductionOrigins();
const SITE_TARGET = TARGETS.find((target) => target.packageDirectory === SITE_PACKAGE);
const SUBDOMAIN_HOSTS = TARGETS.filter((target) => target !== SITE_TARGET).flatMap((target) => target.hosts);

describe('deploy targets', () => {
	it('finds the deployable packages and the registry, so the cases below are not vacuous', () => {
		expect(TARGETS.length).toBeGreaterThanOrEqual(8);
		expect(PRODUCTION_ORIGINS.size, 'no productionOrigin parsed out of verticals.ts').toBe(7);
		expect(SITE_TARGET, `packages/${SITE_PACKAGE}/wrangler.jsonc is missing`).toBeDefined();
	});

	it('deploys every vertical, the documentation site and the landing page — and nothing else', () => {
		const expected = [...[...PRODUCTION_ORIGINS.keys()].map((id) => `examples-${id}`), 'examples-docs', SITE_PACKAGE];

		expect(TARGETS.map((target) => target.packageDirectory).sort()).toEqual(expected.sort());
	});

	it('gives every Worker its own name', () => {
		const names = TARGETS.map((target) => target.config.name);

		expect(new Set(names).size).toBe(names.length);
		for (const name of names) {
			expect(name).toMatch(/^filter-enginez-[a-z0-9-]+$/u);
		}
	});

	it('serves no two sites on one host', () => {
		const hosts = TARGETS.flatMap((target) => target.hosts);

		expect(new Set(hosts).size).toBe(hosts.length);
	});

	for (const target of TARGETS) {
		describe(target.packageDirectory, () => {
			it('is reachable only on its custom domains: no workers.dev URL, no preview URLs', () => {
				expect(target.config.workers_dev, 'set "workers_dev": false').toBe(false);
				expect(target.config.preview_urls, 'set "preview_urls": false').toBe(false);
				expect(target.hosts.length, 'no custom-domain route').toBeGreaterThan(0);
				expect(target.config.routes?.every((route) => route.custom_domain === true), 'every route must be a custom domain').toBe(true);
				for (const host of target.hosts) {
					expect(host === APEX_HOST || host.endsWith(`.${APEX_HOST}`), host).toBe(true);
				}
			});

			it('pins a compatibility date no later than today', () => {
				const date = target.config.compatibility_date ?? '';

				expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
				expect(date <= new Date().toISOString().slice(0, 10), `${date} is in the future`).toBe(true);
			});

			it('deploys a directory its build writes, and only from inside what the build strips', () => {
				const assets = packageRelativeAssets(target);
				const stripped = strippedDirectories(target.packageDirectory);

				expect(assets, 'no assets.directory').not.toBe('.');
				if (corpusLinkedPackages().includes(target.packageDirectory)) {
					// The corpus is linked into this app's static directory, so its deploy output must sit
					// inside a directory the build's last step cleans — or the corpus ships.
					expect(
						stripped.some((directory) => assets === directory || assets.startsWith(`${directory}/`)),
						`${assets} is not inside any directory the build strips (${stripped.join(', ')})`,
					).toBe(true);
				}
			});

			it('handles requests the way its app routes them', () => {
				const { assets } = target.config;

				if (target === SITE_TARGET) {
					return;
				}
				if (isSvelteKit(target.packageDirectory)) {
					// SvelteKit routes on the server: the Worker answers every path that is not a file.
					expect(assets?.not_found_handling).toBeUndefined();
					expect(assets?.binding).toBe('ASSETS');
					if (isSvelteKit2(target.packageDirectory)) {
						// adapter-cloudflare 7 writes the Worker where `main` says, and wrangler deploys this file.
						expect(posix.dirname(posix.normalize(target.config.main ?? '')), 'main must sit in the assets directory').toBe(packageRelativeAssets(target));
					} else {
						// adapter-cloudflare 10 reads `cloudflare.config.ts` alone, writes Cloudflare's Build Output
						// and sets the Worker's entry itself. The deploy job checks and adds to the output's assets
						// directory, so it must be the one that ships.
						expect(target.configPath).toBe(`packages/${target.packageDirectory}/${CLOUDFLARE_CONFIG_FILE}`);
						expect(target.config.main, 'adapter-cloudflare 10 sets the entry; the config names none').toBeUndefined();
						expect(packageRelativeAssets(target)).toBe(BUILD_OUTPUT_ASSETS_DIRECTORY);
					}
					expect(target.config.compatibility_flags).toContain('nodejs_compat');
				} else {
					// Every other app routes on the client, from browser history, and its build writes a shell
					// per page and a 404.html (`routeShells.test.ts`): a known page is a file, any other path
					// the not-found page with a 404. The default `html_handling` serves `wine.html` at /wine.
					expect(assets?.not_found_handling).toBe('404-page');
					expect(assets?.html_handling, 'keep the default html_handling, "auto-trailing-slash"').toBeUndefined();
				}
			});

			it('answers the same-origin /api its dev server proxies — with examples-server’s Worker, or not at all', () => {
				if (target === SITE_TARGET || isSvelteKit(target.packageDirectory)) {
					return;
				}
				if (proxiesApi(target.packageDirectory)) {
					// `run_worker_first` itself, including the corpus files it leaves to the assets, is
					// checked in `staticCorpusAssets.test.ts`.
					expect(target.config.main).toBe(API_WORKER_ENTRY);
					expect(target.config.assets?.binding).toBe('ASSETS');
					expect(workerRunsFirstFor(target.config.assets?.run_worker_first, '/api/query'), 'the Worker must answer /api/*').toBe(true);
				} else {
					// No server-backed route, so the Worker runs for `/.well-known/*` alone
					// (`wellKnownNotFound.test.ts`), and no page, asset or `/api` request is a billed invocation.
					expect(target.config.main).toBe(STATIC_WORKER_ENTRY);
					expect(target.config.assets?.run_worker_first).toEqual(['/.well-known/*']);
					for (const path of ['/', '/books', '/rules/value', '/docs/rules/value', '/assets/index-abc123.js', '/api/query', '/llms.txt']) {
						expect(workerRunsFirstFor(target.config.assets?.run_worker_first, path), `the Worker must not run first for ${path}`).toBe(false);
					}
				}
			});

			it('keeps Cloudflare’s generated bundles out of the package lint', () => {
				// `wrangler dev` writes generated bundles to `.wrangler/` beside the config, and a Build Output
				// build writes the Worker to `.cloudflare/`; a lint that reads them fails with thousands of
				// findings in code nobody wrote.
				const eslintConfig = readRepoFile(`packages/${target.packageDirectory}/eslint.config.js`);

				expect(eslintConfig).toContain("'.wrangler/**'");
				if (target.configPath.endsWith(CLOUDFLARE_CONFIG_FILE)) {
					expect(eslintConfig).toContain("'.cloudflare/**'");
				}
			});
		});
	}
});

describe('a cloudflare.config.ts', () => {
	let scratch = '';

	afterEach(() => {
		if (scratch !== '') {
			rmSync(scratch, { force: true, recursive: true });
			scratch = '';
		}
	});

	/**
	 * Write a config module to a scratch package.
	 *
	 * @param worker - The `worker` object, as source text.
	 * @returns The scratch repository's root and the config's path.
	 */
	function writeConfig(worker: string): { readonly file: string; readonly root: string } {
		scratch = mkdtempSync(join(tmpdir(), 'deploy-targets-'));
		const packagePath = join(scratch, 'packages', 'app');

		mkdirSync(packagePath, { recursive: true });
		writeFileSync(join(packagePath, 'package.json'), '{ "name": "app", "type": "module" }');
		writeFileSync(join(packagePath, CLOUDFLARE_CONFIG_FILE), `export default { worker: ${worker} };\n`);

		return { file: join(packagePath, CLOUDFLARE_CONFIG_FILE), root: scratch };
	}

	it('is read in Wrangler’s field names, so every check above covers it', () => {
		const { file } = writeConfig(`{
			assets: { notFoundHandling: '404-page', runWorkerFirst: ['/api/*'] },
			compatibilityDate: '2026-10-01',
			compatibilityFlags: ['nodejs_compat'],
			domains: ['a.example.com'],
			env: { ASSETS: { type: 'assets' } },
			name: 'app',
			previewUrls: false,
			workersDev: false,
		}`);

		expect(readCloudflareConfig(file)).toEqual({
			assets: { binding: 'ASSETS', directory: BUILD_OUTPUT_ASSETS_DIRECTORY, not_found_handling: '404-page', run_worker_first: ['/api/*'] },
			compatibility_date: '2026-10-01',
			compatibility_flags: ['nodejs_compat'],
			name: 'app',
			preview_urls: false,
			routes: [{ custom_domain: true, pattern: 'a.example.com' }],
			workers_dev: false,
		});
	});

	it('fails on a setting these checks do not read, rather than leaving it unchecked', () => {
		const { file } = writeConfig("{ assets: { htmlHandling: 'none' }, env: { DB: { type: 'd1' } }, name: 'app', triggers: [] }");

		expect(() => readCloudflareConfig(file)).toThrow(/sets triggers, assets\.htmlHandling, env\.DB,/u);
	});

	it('fails without a Worker name', () => {
		expect(() => readCloudflareConfig(writeConfig('{}').file)).toThrow(/declares no worker\.name/u);
	});

	it('cannot sit beside a wrangler.jsonc', () => {
		const { root } = writeConfig("{ name: 'app' }");

		writeFileSync(join(root, 'packages', 'app', 'wrangler.jsonc'), '{}');

		expect(() => listDeployTargets(root)).toThrow(/has both cloudflare\.config\.ts and wrangler\.jsonc/u);
	});
});

describe('production origins', () => {
	it.each([...registryProductionOrigins()])('%s links to the host its Worker is served on', (id, origin) => {
		const target = TARGETS.find((candidate) => candidate.packageDirectory === `examples-${id}`);

		expect(target, `packages/examples-${id} has no deployment config`).toBeDefined();
		expect(target?.hosts.map((host) => `https://${host}`)).toEqual([origin]);
	});
});

describe('the landing page', () => {
	it('is served at the apex and redirects www to it, so the Worker must run first for every page', () => {
		const runWorkerFirst = SITE_TARGET?.config.assets?.run_worker_first;

		expect(SITE_TARGET?.hosts.slice().sort()).toEqual([APEX_HOST, `www.${APEX_HOST}`]);
		for (const pagePath of ['/', '/how-it-works', '/compare', '/how-it-works.html', '/sitemap.xml', '/nope']) {
			expect(workerRunsFirstFor(runWorkerFirst, pagePath), `the Worker must run first for ${pagePath}`).toBe(true);
		}
		expect(SITE_TARGET?.config.main).toBe('./src/worker.ts');
	});

	it('leaves the hashed /assets/ files to the static assets, so _headers caches them', () => {
		// Workers static assets do not apply `_headers` to a response that comes from Worker code.
		expect(workerRunsFirstFor(SITE_TARGET?.config.assets?.run_worker_first, '/assets/Inter-Subset-abc123.woff2')).toBe(false);
	});

	it('generates sitemap.xml in the build, rather than keeping one by hand', () => {
		// The sitemap lists every page of every host, so it is built from the route registries
		// (`src/sitemap/sitemap.ts`, whose own suite pins the pages); a hand-kept copy in `public/` would
		// be served instead and drift.
		expect(existsSync(resolve(REPO_ROOT, 'packages/site/public/sitemap.xml')), 'packages/site/public/sitemap.xml shadows the generated one').toBe(false);
		expect(readRepoFile('packages/site/vite.config.ts')).toMatch(/plugins: \[[^\]]*\bsitemap\(\)/u);
		expect(readRepoFile('packages/site/src/sitemap/sitemap.ts')).toContain('PAGE_PATHS');
	});

	it('lists every deployed host: the apex, the seven apps from the registry, and the documentation site', () => {
		// The sitemap takes the apps' origins from the registry (checked against the custom domains
		// above) and the documentation site's from `DOCS_ORIGIN`, checked here.
		const docsOrigin = /export const DOCS_ORIGIN = '([^']+)';/u.exec(readRepoFile('packages/examples-shared/src/page-meta/pageMeta.ts'))?.[1] ?? '';
		const docsTarget = TARGETS.find((target) => target.packageDirectory === 'examples-docs');
		const listedHosts = new Set([APEX_HOST, ...[...PRODUCTION_ORIGINS.values(), docsOrigin].map((origin) => new URL(origin).hostname)]);

		expect(docsTarget?.hosts.map((host) => `https://${host}`)).toEqual([docsOrigin]);
		expect(TARGETS.flatMap((target) => target.hosts).filter((host) => host !== `www.${APEX_HOST}` && !listedHosts.has(host))).toEqual([]);
	});

	it('builds every page of the apex the sitemap lists, and serves it at its canonical path', () => {
		// The sitemap lists the apex pages the Worker serves (`PAGE_PATHS`). Each must be an HTML entry the
		// site's Vite build renders, at the canonical path the Worker redirects that page's other spellings
		// to, and naming that same URL as its own canonical.
		const apexPages = sitePagePaths();

		expect(apexPages, 'PAGE_PATHS lists no page on the apex besides its root').not.toEqual([]);
		expect(siteBuiltPagePaths().slice().sort()).toEqual(apexPages.slice().sort());
		for (const path of apexPages) {
			const entry = `packages/site${path}.html`;

			expect(existsSync(resolve(REPO_ROOT, entry)), `${entry} is missing`).toBe(true);
			expect(readRepoFile(entry)).toContain(`<link rel="canonical" href="https://${APEX_HOST}${path}" />`);
		}
	});

	it.each(TARGETS.map((target) => target.packageDirectory))('%s serves a robots.txt that allows crawling and names the sitemap', (packageDirectory) => {
		// Every host is its own site to a crawler, and a single-page app answers a missing robots.txt with
		// its HTML shell. The Sitemap line is also what lets the apex's sitemap list this host's URLs.
		const staticDirectory = existsSync(resolve(REPO_ROOT, `packages/${packageDirectory}/static`)) ? 'static' : 'public';

		expect(readRepoFile(`packages/${packageDirectory}/${staticDirectory}/robots.txt`)).toBe(
			`User-agent: *\nAllow: /\n\nSitemap: https://${APEX_HOST}/sitemap.xml\n`,
		);
	});

	it('links to every demo, the docs, npm and both repositories', () => {
		const page = readRepoFile('packages/site/index.html');
		const required = [
			...SUBDOMAIN_HOSTS.map((host) => `https://${host}/`),
			'/how-it-works',
			'/compare',
			'https://www.npmjs.com/org/filter-enginez',
			'https://github.com/mlilli/filter-enginez',
			'https://github.com/mlilli/filter-enginez-examples',
		];

		expect(required.filter((url) => !page.includes(`href="${url}"`))).toEqual([]);
	});

	it('links every demo app from the six cards of the demo grid, at the id the apps link to', () => {
		// Every app's "All demos" link points at `/#demos`, so the section must keep that id. The grid holds
		// six cards, so they fill one, two or three columns with no orphan: one per stack, and the SvelteKit
		// card links both of its apps, SvelteKit 2 and SvelteKit 3. Between them the cards link every app
		// in the registry and nothing else, and no other card links more than its one app.
		const page = readRepoFile('packages/site/index.html');
		const demos = /<section id="demos"[\s\S]*?<\/section>/u.exec(page)?.[0] ?? '';
		const cards = [...demos.matchAll(/<li>([\s\S]*?)<\/li>/gu)].map(([, card]) =>
			[...(card ?? '').matchAll(/<a\b[^>]*\bhref="(https:\/\/[a-z0-9-]+\.filterenginez\.com\/)"/gu)].map(([, href]) => href ?? '').sort(),
		);
		const appHomes = [...PRODUCTION_ORIGINS.values()].map((origin) => `${origin}/`);
		const svelteKitHomes = ['sveltekit', 'sveltekit3'].map((id) => `${PRODUCTION_ORIGINS.get(id) ?? id}/`);

		expect(demos, 'no <section id="demos"> on the home page').not.toBe('');
		expect(cards).toHaveLength(6);
		expect([...new Set(cards.flat())].sort()).toEqual(appHomes.slice().sort());
		expect(cards.filter((links) => links.length !== 1), 'only the SvelteKit card links more than one app').toEqual([svelteKitHomes]);
	});

	it('groups the hero’s four actions two and two, each group named', () => {
		const page = readRepoFile('packages/site/index.html');
		const actions = /<div class="hero-actions">([\s\S]*?)<div class="install">/u.exec(page)?.[1] ?? '';
		const groups = [...actions.matchAll(/role="group" aria-labelledby="([^"]+)"[\s\S]*?<\/ul>/gu)];

		expect(groups.map((group) => [...group[0].matchAll(/<a class="hero-actions__link/gu)].length)).toEqual([2, 2]);
		for (const [, labelId] of groups) {
			expect(actions, `the label #${labelId ?? ''} of a hero group`).toContain(`id="${labelId ?? ''}"`);
		}
	});

	it('declares the apex as canonical and an absolute Open Graph image, and leaves its structured data to the build', () => {
		// Each page's JSON-LD graph is written by the build's `structuredData` plugin from the page's own
		// title and description (`src/structuredData.ts`); a graph written by hand in a page would be a
		// second, drifting copy, and the build refuses it.
		const page = readRepoFile('packages/site/index.html');

		expect(page).toContain(`<link rel="canonical" href="https://${APEX_HOST}/" />`);
		expect(page).toContain(`<meta property="og:image" content="https://${APEX_HOST}/og-card.png" />`);
		expect(page).not.toContain('application/ld+json');
		expect(readRepoFile('packages/site/vite.config.ts')).toMatch(/plugins: \[[^\]]*\bstructuredData\(\)/u);
	});

	it('runs one script, the install command’s copy button, and the 404 page none', () => {
		// The home page reads and works in full without JavaScript; its one enhancement is the copy
		// button beside the install command. Any other script is a new decision, not a drive-by: it has
		// to be added here, on purpose. (The build adds a structured-data `<script>` element, which is not
		// a script.)
		const scripts = (page: string): readonly string[] =>
			[...readRepoFile(page).matchAll(/<script\b[^>]*>/gu)].map(([tag]) => tag).filter((tag) => !tag.includes('application/ld+json'));

		expect(scripts('packages/site/index.html')).toEqual(['<script type="module" src="/src/home/main.ts">']);
		expect(scripts('packages/site/404.html')).toEqual([]);
	});

	it('builds every page with its stylesheet inline and its first screen’s fonts preloaded, and no polyfill script', () => {
		// The pages link their stylesheets in source; the build's `criticalAssets` plugin swaps each link
		// for the stylesheet and preloads the fonts named in `PRELOADED_FONTS`, which must be the brand's
		// subsets (`brandFonts.test.ts` holds those to their sources). Dropping the plugin from the list,
		// or renaming a subset without the list, would bring the render-blocking round trips back, or
		// fail the build on a font it cannot find.
		const config = readRepoFile('packages/site/vite.config.ts');
		const preloaded = /const PRELOADED_FONTS: readonly string\[\] = \[([^\]]*)\];/u.exec(config)?.[1] ?? '';
		const subsets = Object.keys(
			(JSON.parse(readRepoFile('packages/brand/src/fonts/subsets.json')) as { readonly fonts: Readonly<Record<string, unknown>> }).fonts,
		).map((path) => posix.basename(path));

		expect(config).toMatch(/plugins: \[[^\]]*\bcriticalAssets\(\)/u);
		expect(config).toContain('modulePreload: { polyfill: false }');
		expect(subsets.length).toBe(3);
		expect([...preloaded.matchAll(/'([^']+)'/gu)].map(([, name]) => name ?? '').sort()).toEqual(subsets.sort());
	});

	it('keeps that script to the copy button: an entry that imports only its enhancement, which imports nothing', () => {
		const homeDirectory = resolve(REPO_ROOT, 'packages/site/src/home');
		const modules = readdirSync(homeDirectory).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('.d.ts'));
		// Static `from`, bare `import '…'` and dynamic `import('…')` alike.
		const importsOf = (name: string): readonly string[] =>
			[...readFileSync(resolve(homeDirectory, name), 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/gu)].map(
				([, specifier]) => specifier ?? '',
			);

		expect(modules.slice().sort()).toEqual(['installCopy.ts', 'main.ts']);
		expect(importsOf('main.ts')).toEqual(['./installCopy.js']);
		expect(importsOf('installCopy.ts')).toEqual([]);
	});
});

describe('every app’s /about and /compare', () => {
	const verticals = TARGETS.filter((target) => PRODUCTION_ORIGINS.has(target.packageDirectory.replace(/^examples-/u, '')));

	it('covers all seven deployed verticals, so the cases below are not vacuous', () => {
		expect(verticals).toHaveLength(7);
	});

	for (const target of verticals) {
		const directory = `packages/${target.packageDirectory}`;

		it(`${target.packageDirectory} answers /about with a 301 to ${HOW_IT_WORKS_URL}`, () => {
			if (isSvelteKit(target.packageDirectory)) {
				// Served by SvelteKit's own Worker, which `_redirects` never sees: the route redirects.
				const route = readRepoFile(`${directory}/src/routes/about/+server.ts`);

				expect(route).toMatch(
					new RegExp(String.raw`export const GET: RequestHandler = \(\{ url \}\) => redirect\(301, howItWorksUrl\(url\)${externalRedirectOption(target.packageDirectory)}\);`, 'u'),
				);

				return;
			}

			// A static-asset app: Workers static assets apply `public/_redirects` (copied into the build
			// output), but never to a request the Worker answers first.
			const redirects = `${directory}/public/_redirects`;

			expect(existsSync(resolve(REPO_ROOT, redirects)), `${redirects} is missing`).toBe(true);
			expect(readRepoFile(redirects).split('\n')).toContain(ABOUT_REDIRECT_RULE);
			expect(workerRunsFirstFor(target.config.assets?.run_worker_first, '/about'), 'the Worker runs first for /about').toBe(false);
		});
	}

	for (const target of verticals) {
		const directory = `packages/${target.packageDirectory}`;

		it(`${target.packageDirectory} answers /compare with a 301 to ${COMPARE_URL}, keeping the query`, () => {
			if (isSvelteKit(target.packageDirectory)) {
				// Served by SvelteKit's own Worker, which `_redirects` never sees: the route redirects, and
				// appends the request's query itself.
				const route = readRepoFile(`${directory}/src/routes/compare/+server.ts`);

				expect(route).toMatch(
					new RegExp(
						String.raw`export const GET: RequestHandler = \(\{ url \}\) =>\s+redirect\(301, \x60\$\{siteUrl\(COMPARE_PATH, url\)\}\$\{url\.search\}\x60${externalRedirectOption(target.packageDirectory)}\);`,
						'u',
					),
				);
				expect(existsSync(resolve(REPO_ROOT, directory, 'src/routes/compare/+page.svelte')), 'an in-app compare page').toBe(false);

				return;
			}

			const lines = readRepoFile(`${directory}/public/_redirects`).split('\n');

			expect(COMPARE_REDIRECT_RULES.filter((rule) => !lines.includes(rule))).toEqual([]);
			// A destination carrying its own `?` would REPLACE the visitor's query, dropping their state.
			expect(lines.filter((line) => line.startsWith('/compare') && line.includes('?'))).toEqual([]);
			expect(workerRunsFirstFor(target.config.assets?.run_worker_first, '/compare'), 'the Worker runs first for /compare').toBe(false);
		});
	}

	it('reads run_worker_first the way Workers does, so the case above can fail', () => {
		expect(workerRunsFirstFor(['/api/*'], '/about')).toBe(false);
		expect(workerRunsFirstFor(['/api/*'], '/api/query')).toBe(true);
		expect(workerRunsFirstFor(['/api/*', '!/api/corpus/*'], '/api/query')).toBe(true);
		// A negative pattern wins over a positive one, whatever their order.
		expect(workerRunsFirstFor(['/api/*', '!/api/corpus/*'], '/api/corpus/wine.json')).toBe(false);
		expect(workerRunsFirstFor(['!/api/corpus/*', '/api/*'], '/api/corpus/wine.json')).toBe(false);
		// `*` matches across `/`, and every other character is literal.
		expect(workerRunsFirstFor(['/api/*'], '/api/a/b')).toBe(true);
		expect(workerRunsFirstFor(['/api.json'], '/api-json')).toBe(false);
		// A negative pattern alone sends nothing to the Worker.
		expect(workerRunsFirstFor(['!/api/corpus/*'], '/about')).toBe(false);
		expect(workerRunsFirstFor(true, '/about')).toBe(true);
		expect(workerRunsFirstFor(undefined, '/about')).toBe(false);
	});
});

describe('the deploy job', () => {
	const job = deployJobBlock();
	const workflow = readRepoFile('.github/workflows/ci.yml');
	/** Where the job first uploads anything, with either tool. */
	const UPLOAD_INDEX = job.search(/pnpm exec (?:cf|wrangler) deploy/u);

	it('exists in ci.yml, so the cases below are not vacuous', () => {
		expect(UPLOAD_INDEX).toBeGreaterThan(-1);
	});

	it('takes its matrix from the deployment configs rather than a list of its own', () => {
		expect(workflow).toContain('node scripts/list-deploy-targets.mjs --github-output');
		expect(job).toContain('fromJSON(needs.gates.outputs.deploy-targets)');
		for (const target of TARGETS) {
			expect(job, `${target.packageName} is named in the deploy job — derive it instead`).not.toContain(target.packageName);
		}
	});

	it('runs only after the gates pass, only for a push to main, and lets every site finish', () => {
		expect(job).toMatch(/^ {4}needs: gates$/mu);
		expect(job).toContain("if: github.event_name == 'push' && github.ref == 'refs/heads/main'");
		expect(job).toMatch(/^ {6}fail-fast: false$/mu);
	});

	it('builds SvelteKit for Workers, and turbo passes the switch through to the build', () => {
		const turbo = parseJsonc(readRepoFile('turbo.json')) as { readonly tasks: { readonly build: { readonly env?: readonly string[] } } };

		expect(job).toMatch(/^ {6}SVELTEKIT_ADAPTER: cloudflare$/mu);
		expect(turbo.tasks.build.env).toContain('SVELTEKIT_ADAPTER');
	});

	it('deploys each site from its package directory, with the tool its config belongs to', () => {
		expect(job).toContain('cd "$(dirname "$TARGET_CONFIG")"');
		expect(job).toMatch(/^ {12}\*\/cloudflare\.config\.ts\) pnpm exec cf deploy --prebuilt ;;$/mu);
		expect(job).toMatch(/^ {12}\*\) pnpm exec wrangler deploy ;;$/mu);
		// Without `--prebuilt`, `cf` builds again and uploads an output no step above has checked.
		expect(job.match(/\bcf deploy\b(?! --prebuilt)/gu)).toBeNull();
	});

	it('lists the matrix after the install, which a cloudflare.config.ts needs to load', () => {
		const listing = workflow.indexOf('node scripts/list-deploy-targets.mjs --github-output');
		const install = workflow.indexOf('- name: Install (frozen lockfile)');

		expect(install).toBeGreaterThan(-1);
		expect(listing).toBeGreaterThan(install);
	});

	it('checks the deploy output for the local-only wine corpus before uploading it, unconditionally', () => {
		expect(job.indexOf("-name 'data-real-*'")).toBeGreaterThan(-1);
		expect(job.indexOf("-name 'data-real-*'")).toBeLessThan(UPLOAD_INDEX);
		// No step of the job is conditional: an `if:` on the corpus check (or on the build before it)
		// would let a deploy upload whatever the directory holds.
		expect(job).not.toMatch(/^ {8}if:/mu);
	});

	it('ships each bundled font’s OFL.txt with every site, before uploading it', () => {
		// The SIL Open Font License travels with the fonts (NOTICE.md), and every site serves them.
		// The step copies with a glob, so every font directory must hold its own license for the glob to
		// find — a font added without one would ship unlicensed and the step would not notice.
		const fontDirectories = readdirSync(resolve(REPO_ROOT, 'packages/brand/src/fonts'), { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name);

		expect(fontDirectories.length).toBeGreaterThanOrEqual(3);
		expect(fontDirectories.filter((font) => !existsSync(resolve(REPO_ROOT, 'packages/brand/src/fonts', font, 'OFL.txt')))).toEqual([]);
		expect(job.indexOf('packages/brand/src/fonts/*/OFL.txt')).toBeGreaterThan(-1);
		expect(job.indexOf('packages/brand/src/fonts/*/OFL.txt')).toBeLessThan(UPLOAD_INDEX);
	});

	it('is never cancelled midway on main by a newer run', () => {
		expect(workflow).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
	});
});
