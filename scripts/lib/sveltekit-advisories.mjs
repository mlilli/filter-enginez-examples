/**
 * What the four accepted SvelteKit advisories rest on, for `scripts/recheck-accepted-advisories.mjs`.
 *
 * @remarks
 * Each advisory concerns `examples-sveltekit`, on SvelteKit 2, and is patched only on SvelteKit 3. Each is
 * accepted because the app never uses the vulnerable feature, and holds only while two things stay true:
 *
 * - **The app still avoids the feature.** Static, no network: {@link sourcesMatching} and
 *   {@link remoteFunctionsUnused} read the app's sources. `tests/tooling/acceptedAdvisoryParity.test.ts`
 *   asserts the same continuously.
 * - **No fix has reached the app's major.** {@link readKitLine} asks the registry for the newest releases on
 *   it, and {@link fixUnreleased} fails an acceptance the day the newest one past the quarantine is outside
 *   the advisory's range. Nothing else would say so: the suppression hides the advisory from `pnpm audit`,
 *   and Dependabot opens no pull request for a dismissed alert.
 *
 * @packageDocumentation
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** The endpoint `npm audit` asks: it lists only the advisories whose range covers the versions asked about. */
export const BULK_ADVISORY_URL = 'https://registry.npmjs.org/-/npm/v1/security/advisories/bulk';

/** The app the four advisories concern, relative to the repository root. */
const APP = 'packages/examples-sveltekit';

/**
 * A check's result, as the recheck reports it.
 *
 * @typedef {object} Outcome
 * @property {string} action - What to do when it does not hold.
 * @property {string} detail - What was found.
 * @property {boolean} holds - Whether the premise holds.
 */

/**
 * A release and the advisories against it.
 *
 * @typedef {object} Release
 * @property {string} version - The published version.
 * @property {string[]} advisories - The GHSA IDs whose range covers it.
 */

/**
 * The newest releases on the app's SvelteKit major.
 *
 * @typedef {object} KitLine
 * @property {Release} installable - The newest release past the quarantine.
 * @property {number} major - The app's SvelteKit major.
 * @property {Release | undefined} newest - A later release still inside the quarantine, when there is one.
 */

/**
 * Which of the app's source files match `pattern`, out of how many read.
 *
 * @remarks
 * The count is returned so a check can refuse to pass on zero files.
 *
 * @param {string} root - The repository root.
 * @param {RegExp} pattern - What to look for.
 * @returns {{ matching: string[], read: number }} The matching files, relative to the app, and the count read.
 */
export function sourcesMatching(root, pattern) {
	const app = join(root, APP);
	const files = readdirSync(join(app, 'src'), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && /\.(?:svelte|ts|js)$/u.test(entry.name))
		.map((entry) => join(entry.parentPath, entry.name));

	return {
		matching: files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((file) => relative(app, file)).sort(),
		read: files.length,
	};
}

/**
 * Whether the app uses no remote functions, the feature two of the advisories live in.
 *
 * @remarks
 * Remote functions need the `kit.experimental.remoteFunctions` flag in `svelte.config.js`, a `*.remote.ts`
 * (or `.js`) module, and `form`, `query` or `command` from `$app/server`; any one of them appearing is a
 * reason to re-decide.
 *
 * @param {string} root - The repository root.
 * @returns {Outcome} The check's result.
 */
export function remoteFunctionsUnused(root) {
	const app = join(root, APP);
	const found = readdirSync(join(app, 'src'), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && /\.remote\.[jt]s$/u.test(entry.name))
		.map((entry) => `${relative(app, join(entry.parentPath, entry.name))} is a remote module`);
	const { matching, read } = sourcesMatching(root, /['"]\$app\/server['"]/u);

	found.push(...matching.map((file) => `${file} imports $app/server`));

	if (/\bremoteFunctions\b/u.test(readFileSync(join(app, 'svelte.config.js'), 'utf8'))) {
		found.push('svelte.config.js sets remoteFunctions');
	}

	return {
		action: read === 0
			? 'no examples-sveltekit source file was read — fix the scan before trusting this premise'
			: 'examples-sveltekit now uses remote functions — this acceptance no longer holds; move to kit 3.1.1 or later',
		detail: `remote functions in ${String(read)} examples-sveltekit files and svelte.config.js: ${found.sort().join(', ') || 'none'}`,
		holds: read > 0 && found.length === 0,
	};
}

/**
 * The GHSA IDs the registry lists against one version of a package.
 *
 * @remarks
 * An accepted GHSA missing from the answer means that version is outside its range: fixed there, or the
 * advisory was withdrawn.
 *
 * @param {string} name - Package name, scoped names included.
 * @param {string} version - The published version to ask about.
 * @param {typeof fetch} [fetcher] - The network; `fetch`.
 * @returns {Promise<string[]>} The GHSA IDs whose range covers `version`.
 * @throws {Error} When the endpoint fails, or lists an advisory with no GHSA ID, which could not be matched.
 */
export async function advisoriesAgainst(name, version, fetcher = fetch) {
	const response = await fetcher(BULK_ADVISORY_URL, {
		body: JSON.stringify({ [name]: [version] }),
		headers: { 'content-type': 'application/json' },
		method: 'POST',
	});

	if (!response.ok) {
		throw new Error(`the advisory endpoint returned ${String(response.status)} for ${name}@${version}`);
	}

	/** @type {Record<string, { url?: string }[] | undefined>} */
	const advisories = await response.json();

	return (advisories[name] ?? []).map((advisory) => {
		const ghsa = /GHSA(?:-[0-9a-z]{4}){3}/u.exec(advisory.url ?? '')?.[0];

		if (ghsa === undefined) {
			throw new Error(`an advisory against ${name}@${version} names no GHSA ID: ${advisory.url ?? 'no url'}`);
		}

		return ghsa;
	});
}

/**
 * Compares two `x.y.z` versions.
 *
 * @param {string} left - A version.
 * @param {string} right - A version.
 * @returns {number} Negative when `left` sorts first, positive when `right` does, zero when equal.
 */
function byVersion(left, right) {
	const l = left.split('.').map(Number);
	const r = right.split('.').map(Number);

	return (l[0] ?? 0) - (r[0] ?? 0) || (l[1] ?? 0) - (r[1] ?? 0) || (l[2] ?? 0) - (r[2] ?? 0);
}

/**
 * The newest SvelteKit releases on the app's major, and the advisories against each.
 *
 * @remarks
 * The major is the first number in the app's declared `@sveltejs/kit` range. Prereleases are skipped. A
 * release counts as installable once it is older than the quarantine, which `pnpm install` enforces.
 *
 * @param {string} root - The repository root.
 * @param {number} quarantineMs - pnpm's `minimumReleaseAge`, in milliseconds.
 * @param {{ fetcher?: typeof fetch, now?: number }} [options] - The network (`fetch`) and the time (`Date.now()`).
 * @returns {Promise<KitLine>} The releases checked.
 * @throws {Error} When the app declares no SvelteKit, the registry fails, or no release on the major is past
 *   the quarantine.
 */
export async function readKitLine(root, quarantineMs, { fetcher = fetch, now = Date.now() } = {}) {
	/** @type {{ dependencies?: Record<string, string>, devDependencies?: Record<string, string> }} */
	const app = JSON.parse(readFileSync(join(root, APP, 'package.json'), 'utf8'));
	const range = app.dependencies?.['@sveltejs/kit'] ?? app.devDependencies?.['@sveltejs/kit'];
	const major = Number(/\d+/u.exec(range ?? '')?.[0] ?? Number.NaN);

	if (Number.isNaN(major)) {
		throw new Error(`examples-sveltekit declares no @sveltejs/kit major (${range ?? 'none'})`);
	}

	const response = await fetcher('https://registry.npmjs.org/@sveltejs%2Fkit');

	if (!response.ok) {
		throw new Error(`registry returned ${String(response.status)} for @sveltejs/kit`);
	}

	/** @type {{ time?: Record<string, string>, versions?: Record<string, unknown> }} */
	const document = await response.json();
	const releases = Object.keys(document.versions ?? {})
		.filter((version) => /^\d+\.\d+\.\d+$/u.test(version) && Number(version.split('.')[0]) === major)
		.sort(byVersion);
	const installable = releases.filter((version) => Date.parse(document.time?.[version] ?? '') <= now - quarantineMs).at(-1);
	const newest = releases.at(-1);

	if (installable === undefined || newest === undefined) {
		throw new Error(`the registry lists no @sveltejs/kit ${String(major)}.x release past the quarantine`);
	}

	return {
		installable: { advisories: await advisoriesAgainst('@sveltejs/kit', installable, fetcher), version: installable },
		major,
		newest: newest === installable
			? undefined
			: { advisories: await advisoriesAgainst('@sveltejs/kit', newest, fetcher), version: newest },
	};
}

/**
 * A SvelteKit acceptance's outcome: its feature check, and whether a fix has reached the app's major.
 *
 * @remarks
 * It holds only while the feature check holds AND the newest release on the major past the quarantine is
 * still in the advisory's range. A later release inside the quarantine is reported, and fails nothing yet.
 *
 * @param {KitLine} line - {@link readKitLine}'s result.
 * @param {string} ghsa - The accepted advisory.
 * @param {Outcome} feature - The feature check's outcome.
 * @returns {Outcome} The combined outcome.
 */
export function fixUnreleased(line, ghsa, feature) {
	const { installable, major, newest } = line;
	const fixed = !installable.advisories.includes(ghsa);
	const later = newest === undefined
		? ''
		: `; ${newest.version}, inside the quarantine, is ${newest.advisories.includes(ghsa) ? 'in' : 'OUT OF'} its range`;
	const actions = feature.holds ? [] : [feature.action];

	if (fixed) {
		actions.push(
			`@sveltejs/kit ${installable.version} is past the quarantine and outside this advisory's range (fixed on `
				+ `the ${String(major)}.x line, or the advisory was withdrawn): move examples-sveltekit to it and retire this acceptance`,
		);
	}

	return {
		action: actions.join('. Also: '),
		detail: `${feature.detail}; newest kit ${String(major)}.x past the quarantine, ${installable.version}, is `
			+ `${fixed ? 'OUT OF' : 'in'} its range${later}`,
		holds: feature.holds && !fixed,
	};
}
