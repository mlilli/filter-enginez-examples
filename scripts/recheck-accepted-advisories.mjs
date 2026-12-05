#!/usr/bin/env node
/**
 * Re-check the stated precondition of every accepted advisory, against the registry.
 *
 * @remarks
 * Usage: `node scripts/recheck-accepted-advisories.mjs`
 *   Exits **non-zero** when any precondition no longer holds — i.e. when an advisory this repo
 *   suppresses has become fixable and the suppression should be retired.
 *
 * ## Why this exists
 *
 * `auditConfig.ignoreGhsas` makes `pnpm audit` print "All found vulnerabilities were already reviewed
 * and decided to be ignored". That is the right outcome for advisories that genuinely cannot be
 * fixed yet — but it has a sharp edge, and the question that exposes it is why a **high** is being
 * hidden at all:
 *
 * 🔴 **Every justification is conditional on a dependency tree that moves, and nothing re-evaluates
 * the conditions.** The re-review triggers were prose ("re-review when deepmerge publishes a fix"), in
 * a file no gate reads. `pnpm audit` cannot tell you the premise expired — suppression is exactly what
 * stops it from mentioning the package at all. So an unfixable high in dev tooling would stay
 * invisible on the day it became fixable, which is the moment you most want to hear about it.
 *
 * ⚠ The shape is common: a suppression whose package has left the tree is inert, and one whose
 * recorded trigger has already fired stays silent anyway. **A dormant claim is not a checked one.**
 * This script is the instrument that makes each acceptance falsifiable.
 *
 * ## Why a script rather than a vitest guard
 *
 * It needs the network, which a vitest guard must not — so it is run by hand whenever an
 * acceptance is added or reviewed, and every Monday by `.github/workflows/audit.yml`. The
 * preconditions that need **no** network (that no math extension is enabled, which is what makes the
 * KaTeX advisory unreachable, and that `examples-sveltekit` avoids the features of the SvelteKit
 * advisories) are ALSO asserted in `tests/tooling/acceptedAdvisoryParity.test.ts`, because they are
 * the only ones a change inside this repo can invalidate, and they are free to check there. Those
 * SvelteKit acceptances also fail once a fix reaches the app's major (`scripts/lib/sveltekit-advisories.mjs`).
 *
 * 🟢 The division is deliberate: static preconditions are guarded continuously, registry preconditions
 * are re-checked weekly and on demand. Neither is left to memory.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { fixUnreleased, readKitLine, remoteFunctionsUnused, sourcesMatching } from './lib/sveltekit-advisories.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Compare two dot-separated numeric versions.
 *
 * @remarks
 * Deliberately NOT a `semver` dependency. Every version this script compares is a plain `x.y.z`
 * release (e.g. `3.0.3`), `semver` is not a root dependency, and adding one to a
 * supply-chain script to parse four numbers would be its own small joke. Prereleases would need real
 * semver — if one ever appears here, that is the moment to take the dependency rather than to extend
 * this.
 *
 * @param {string} left - A version string.
 * @param {string} right - A version string.
 * @returns {number} Negative when `left` sorts first, positive when `right` does, zero when equal.
 */
function compareVersions(left, right) {
	const l = left.split('.').map(Number);
	const r = right.split('.').map(Number);

	for (let i = 0; i < Math.max(l.length, r.length); i++) {
		const diff = (l[i] ?? 0) - (r[i] ?? 0);

		if (diff !== 0) {
			return diff;
		}
	}

	return 0;
}

/**
 * The subset of a registry manifest this script reads.
 *
 * @remarks
 * Declared rather than left implicit because `tsconfig.node.json` type-checks `scripts/**` with
 * `checkJs`, so `response.json()`'s `any` would otherwise spread untyped property access through every
 * precondition, and an implicit-any parameter fails `pnpm typecheck`.
 *
 * @typedef {object} RegistryManifest
 * @property {string} version - The published version of the `latest` dist-tag.
 * @property {Record<string, string> | undefined} [dependencies] - Runtime deps, when the check needs them.
 */

/**
 * The `latest` dist-tag manifest for a package.
 *
 * @param {string} name - Package name, scoped names included.
 * @returns {Promise<RegistryManifest>} The parsed manifest.
 */
async function latestManifest(name) {
	const url = `https://registry.npmjs.org/${name.replace('/', '%2F')}/latest`;
	const response = await fetch(url);

	if (!response.ok) {
		throw new Error(`registry returned ${String(response.status)} for ${name}`);
	}

	return response.json();
}

/**
 * The names of the packages whose lockfile snapshot depends on `name`, sorted and deduplicated.
 *
 * @remarks
 * Local, no network: it reads `pnpm-lock.yaml`'s `snapshots` section, where each entry lists the
 * versions it resolved for its dependencies. A premise that names the callers of a vulnerable package
 * uses it to notice a new caller, whose use of it nobody has read yet.
 *
 * @param {string} name - The dependency to look for.
 * @param {(version: string) => boolean} [accepts] - Keeps only dependents whose resolved version passes.
 * @returns {string[]} The dependents' package names.
 */
function lockfileDependents(name, accepts = () => true) {
	const lockfile = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');
	const snapshots = lockfile.slice(lockfile.indexOf('\nsnapshots:\n'));
	const dependents = new Set();
	let current = '';

	for (const line of snapshots.split('\n')) {
		const entry = /^ {2}'?(?<key>@?[^@\s']+)@/u.exec(line);

		if (entry?.groups !== undefined) {
			current = entry.groups['key'] ?? '';
		} else if (line.startsWith(`      ${name}: `) || line.startsWith(`      '${name}': `)) {
			const resolved = line.slice(line.indexOf(': ') + 2).replace(/^'|\(.*$|'$/gu, '');

			if (accepts(resolved)) {
				dependents.add(current);
			}
		}
	}

	return [...dependents].sort();
}

/**
 * When a version was published, in milliseconds since the epoch.
 *
 * @remarks
 * It reads the package's full registry document, whose `time` map the `latest` manifest lacks. Only a
 * check that has found a fix calls it, so the larger documents are fetched rarely.
 *
 * @param {string} name - Package name, scoped names included.
 * @param {string} version - The published version.
 * @returns {Promise<number>} The publish time.
 */
async function publishedAt(name, version) {
	const response = await fetch(`https://registry.npmjs.org/${name.replace('/', '%2F')}`);

	if (!response.ok) {
		throw new Error(`registry returned ${String(response.status)} for ${name}`);
	}

	/** @type {{ time?: Record<string, string> }} */
	const document = await response.json();
	const published = Date.parse(document.time?.[version] ?? '');

	if (Number.isNaN(published)) {
		throw new Error(`the registry gives no publish time for ${name}@${version}`);
	}

	return published;
}

/**
 * pnpm's release-age quarantine, read from `pnpm-workspace.yaml`, in milliseconds.
 *
 * @remarks
 * A fix inside the quarantine cannot be installed yet (`pnpm install` refuses it), so it does not
 * expire an acceptance; it does on the day the quarantine ends.
 *
 * @returns {number} `minimumReleaseAge`, converted from minutes.
 */
function releaseAgeMs() {
	const minutes = /^minimumReleaseAge:\s*(?<minutes>\d+)\s*$/mu.exec(readFileSync(join(ROOT, 'pnpm-workspace.yaml'), 'utf8'));

	if (minutes?.groups === undefined) {
		throw new Error('pnpm-workspace.yaml sets no minimumReleaseAge');
	}

	return Number(minutes.groups['minutes']) * 60_000;
}

/**
 * The major version a dependency range starts at: 11 for `^11.0.5` or `~11.0.4`.
 *
 * @param {string} range - A range as a manifest declares it.
 * @returns {number} The first number in it, or `NaN` when there is none.
 */
function majorOf(range) {
	return Number(/\d+/u.exec(range)?.[0] ?? Number.NaN);
}

/**
 * The versions of `name` the lockfile resolves, sorted and deduplicated.
 *
 * @remarks
 * Local, no network: the keys of `pnpm-lock.yaml`'s `snapshots` section. A premise that rests on having
 * read a package's code holds only for the version that was read.
 *
 * @param {string} name - Package name, scoped names included.
 * @returns {string[]} The versions, e.g. `['0.2.0']`.
 */
function lockfileVersions(name) {
	const lockfile = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');
	const snapshots = lockfile.slice(lockfile.indexOf('\nsnapshots:\n'));
	const versions = new Set();

	for (const line of snapshots.split('\n')) {
		const entry = /^ {2}'?(?<key>@?[^@\s']+)@(?<version>[^(:'\s]+)/u.exec(line);

		if (entry?.groups !== undefined && entry.groups['key'] === name) {
			versions.add(entry.groups['version'] ?? '');
		}
	}

	return [...versions].sort();
}

/**
 * The packages that resolve minimatch 10, and how each moves to 11.
 *
 * @remarks
 * `via`: only a release of that package moves this one, by allowing the major in `from`, the first on
 * minimatch 11 (editorconfig 4.0.0). The rest move with their own release, which their parents' ranges
 * admit or which typescript-eslint ships in lockstep. glob is on minimatch 11 through the
 * `glob@^13.0.0` override. Both minimatch acceptances read it.
 *
 * @type {Readonly<Record<string, { via?: string, from?: number }>>}
 */
const MINIMATCH_MOVES = {
	'@eslint/config-array': {},
	'@typescript-eslint/typescript-estree': {},
	editorconfig: { from: 4, via: 'js-beautify' },
	eslint: {},
	'eslint-plugin-jsx-a11y-x': {},
};

/**
 * Which packages resolve a minimatch older than a fix, and whether each can move to one.
 *
 * @param {string} patchedIn - The first fixed version, e.g. `11.0.1`.
 * @returns {Promise<{ installable: string[], quarantined: string[], unfixed: string[], unread: string[], vulnerable: string[] }>}
 *   The dependents on an older minimatch, those {@link MINIMATCH_MOVES} does not know, and, for the
 *   rest, whether their latest release is on minimatch 11 and past the quarantine.
 */
async function minimatchStatus(patchedIn) {
	const vulnerable = lockfileDependents('minimatch', (version) => compareVersions(version, patchedIn) < 0);
	const unread = vulnerable.filter((dependent) => !Object.hasOwn(MINIMATCH_MOVES, dependent));
	const quarantine = releaseAgeMs();
	/** @type {string[]} */
	const installable = [];
	/** @type {string[]} */
	const quarantined = [];
	/** @type {string[]} */
	const unfixed = [];

	for (const dependent of vulnerable) {
		const move = MINIMATCH_MOVES[dependent];

		if (move === undefined) {
			continue;
		}

		const owner = move.via ?? dependent;
		const latest = await latestManifest(owner);
		const range = latest.dependencies?.[move.via === undefined ? 'minimatch' : dependent];
		const label = move.via === undefined
			? `${dependent}@${latest.version} (minimatch ${range ?? 'dropped'})`
			: `${dependent} via ${owner}@${latest.version} (${dependent} ${range ?? 'dropped'})`;

		if (range !== undefined && !(majorOf(range) >= (move.from ?? 11))) {
			unfixed.push(label);
			continue;
		}

		const clears = (await publishedAt(owner, latest.version)) + quarantine;

		if (clears <= Date.now()) {
			installable.push(label);
		} else {
			quarantined.push(`${label}, installable from ${new Date(clears).toISOString().slice(0, 16)}Z`);
		}
	}

	return { installable, quarantined, unfixed, unread, vulnerable };
}

/**
 * The line a minimatch acceptance reports.
 *
 * @param {Awaited<ReturnType<typeof minimatchStatus>>} status - {@link minimatchStatus}'s result.
 * @param {string} patchedIn - The first fixed version.
 * @returns {string} What was found.
 */
function minimatchDetail(status, patchedIn) {
	return `minimatch < ${patchedIn} resolved for: ${status.vulnerable.join(', ') || 'none'}; `
		+ `no fix yet: ${status.unfixed.join(', ') || 'none'}; `
		+ `fixed, inside the quarantine: ${status.quarantined.join(', ') || 'none'}; `
		+ `fixed and installable: ${status.installable.join(', ') || 'none'}`;
}

/** @type {Promise<import('./lib/sveltekit-advisories.mjs').KitLine> | undefined} */
let kitLine;

/**
 * A SvelteKit acceptance's outcome: its feature check, and whether a fix has reached examples-sveltekit's major.
 *
 * @param {string} ghsa - The accepted advisory.
 * @param {import('./lib/sveltekit-advisories.mjs').Outcome} feature - The feature check's outcome.
 * @returns {Promise<import('./lib/sveltekit-advisories.mjs').Outcome>} The combined outcome; the registry is read once.
 */
async function sveltekitOutcome(ghsa, feature) {
	kitLine ??= readKitLine(ROOT, releaseAgeMs());

	return fixUnreleased(await kitLine, ghsa, feature);
}

/**
 * The accepted advisories and the PRECONDITION each acceptance rests on.
 *
 * @remarks
 * ⚠ This list is held to `auditConfig.ignoreGhsas` and to `SECURITY.md`'s table by
 * `tests/tooling/acceptedAdvisoryParity.test.ts` — all three must name the same GHSA set. Adding a
 * suppression without a precondition here fails that guard, which is the point: an acceptance with no
 * stated, checkable premise is exactly the kind that silently expires.
 */
/** @type {{ check: (ghsa: string) => Promise<{ action: string, detail: string, holds: boolean }>, ghsa: string, premise: string, severity: string }[]} */
const ACCEPTED = [
	{
		// Static — no network. Mirrored in acceptedAdvisoryParity.test.ts, which runs continuously.
		check() {
			const config = readFileSync(join(ROOT, '.markdownlint-cli2.yaml'), 'utf8');
			const enabled = /^\s*(?:math|katex)\s*:/imu.test(config);

			return Promise.resolve({
				action: 'math is now enabled — KaTeX renders, so this acceptance no longer holds',
				detail: `.markdownlint-cli2.yaml ${enabled ? 'ENABLES a math/katex setting' : 'enables no math extension'}`,
				holds: !enabled,
			});
		},
		ghsa: 'GHSA-238p-pmpm-9mq7',
		premise: 'no math extension is enabled, so KaTeX never renders',
		severity: 'low',
	},
	{
		async check() {
			// Each dependent was read for `optimizationLevel`: every caller leaves it at the default, 1.
			// editorconfig is reached only through js-beautify's command-line tool, so it is allowed only
			// while js-beautify is its sole parent.
			const status = await minimatchStatus('11.0.1');
			const cliOnly = lockfileDependents('editorconfig').join() === 'js-beautify';
			let action = `${status.unread.join(', ')} now resolve(s) minimatch 10 — check whether it sets optimizationLevel >= 2`;

			if (status.vulnerable.length === 0) {
				action = 'nothing in the lockfile resolves minimatch < 11.0.1 any more — retire this acceptance';
			} else if (status.installable.length > 0) {
				action = `upgrade ${status.installable.join(', ')}: past the quarantine and on minimatch 11. `
					+ 'Retire this acceptance once nothing resolves minimatch < 11.0.1';
			} else if (!cliOnly) {
				action = 'editorconfig gained a parent besides js-beautify — check whether that caller runs it';
			}

			return {
				action,
				detail: `${minimatchDetail(status, '11.0.1')}; editorconfig ${cliOnly ? 'only' : 'NOT only'} under js-beautify`,
				holds: status.vulnerable.length > 0 && status.unread.length === 0 && status.installable.length === 0 && cliOnly,
			};
		},
		ghsa: 'GHSA-g3hv-75wg-m249',
		premise: 'every package resolving minimatch 10 has no release on 11 past the quarantine, and editorconfig is reached only through js-beautify\'s CLI',
		severity: 'moderate',
	},
	{
		async check() {
			// The version of each dependent whose code was read for `minimatch.escape`. eslint-plugin-jsx-a11y-x
			// calls only `minimatch(name, pattern)`. editorconfig calls `escape` on a path prefix, but runs only
			// in js-beautify's command-line tool, so it is allowed only while js-beautify is its sole parent.
			/** @type {Record<string, string>} */
			const reviewed = { editorconfig: '3.0.2', 'eslint-plugin-jsx-a11y-x': '0.2.0' };
			const status = await minimatchStatus('11.0.8');
			const unreviewed = status.vulnerable.filter((dependent) => lockfileVersions(dependent).join() !== reviewed[dependent]);
			const cliOnly = lockfileDependents('editorconfig').join() === 'js-beautify';
			let action = `${unreviewed.join(', ')} resolve(s) minimatch < 11.0.8 at a version nobody read — check whether it calls minimatch.escape`;

			if (status.vulnerable.length === 0) {
				action = 'nothing in the lockfile resolves minimatch < 11.0.8 any more — retire this acceptance';
			} else if (status.installable.length > 0) {
				action = `upgrade ${status.installable.join(', ')}: past the quarantine and on minimatch 11. `
					+ 'Retire this acceptance once nothing resolves minimatch < 11.0.8';
			} else if (!cliOnly) {
				action = 'editorconfig gained a parent besides js-beautify — check whether that caller runs it';
			}

			return {
				action,
				detail: `${minimatchDetail(status, '11.0.8')}; read for escape: ${status.vulnerable.map((dependent) => `${dependent}@${lockfileVersions(dependent).join('/')}`).join(', ') || 'none'}; `
					+ `editorconfig ${cliOnly ? 'only' : 'NOT only'} under js-beautify`,
				holds: status.vulnerable.length > 0 && unreviewed.length === 0 && status.installable.length === 0 && cliOnly,
			};
		},
		ghsa: 'GHSA-c859-jr93-m5j4',
		premise: 'every package resolving minimatch < 11.0.8 is at the version read, none calls minimatch.escape outside js-beautify\'s CLI, and none has a release on 11 past the quarantine',
		severity: 'moderate',
	},
	{
		// The feature is checked statically, as acceptedAdvisoryParity.test.ts does; the fix, on the registry.
		check(ghsa) {
			const { matching, read } = sourcesMatching(ROOT, /use:enhance/u);

			return sveltekitOutcome(ghsa, {
				action: read === 0
					? 'no examples-sveltekit source file was read — fix the scan before trusting this premise'
					: 'examples-sveltekit now uses use:enhance — this acceptance no longer holds; move to kit 3',
				detail: `use:enhance in ${String(read)} examples-sveltekit files: ${matching.join(', ') || 'none'}`,
				holds: read > 0 && matching.length === 0,
			});
		},
		ghsa: 'GHSA-pfhg-q3qv-9q6r',
		premise: 'examples-sveltekit has no use:enhance form, so the open redirect cannot occur, and no kit release on its major past the quarantine is fixed',
		severity: 'low',
	},
	{
		// The feature is checked statically, as acceptedAdvisoryParity.test.ts does; the fix, on the registry.
		check(ghsa) {
			const { matching, read } = sourcesMatching(ROOT, /\bsetHeaders\b/u);

			return sveltekitOutcome(ghsa, {
				action: read === 0
					? 'no examples-sveltekit source file was read — fix the scan before trusting this premise'
					: 'examples-sveltekit now calls setHeaders — this acceptance no longer holds; move to kit 3',
				detail: `setHeaders in ${String(read)} examples-sveltekit files: ${matching.join(', ') || 'none'}`,
				holds: read > 0 && matching.length === 0,
			});
		},
		ghsa: 'GHSA-27mw-82g8-phjj',
		premise: 'examples-sveltekit never calls setHeaders, so no cache-control value reaches a prerendered page, and no kit release on its major past the quarantine is fixed',
		severity: 'low',
	},
	{
		// The feature is checked statically, as acceptedAdvisoryParity.test.ts does; the fix, on the registry.
		check(ghsa) {
			return sveltekitOutcome(ghsa, remoteFunctionsUnused(ROOT));
		},
		ghsa: 'GHSA-3r8g-jcqq-3p5j',
		premise: 'examples-sveltekit uses no remote functions, so no remote form parses request data, and no kit release on its major past the quarantine is fixed',
		severity: 'high',
	},
	{
		// The feature is checked statically, as acceptedAdvisoryParity.test.ts does; the fix, on the registry.
		check(ghsa) {
			return sveltekitOutcome(ghsa, remoteFunctionsUnused(ROOT));
		},
		ghsa: 'GHSA-6cf5-gc4q-fm3x',
		premise: 'examples-sveltekit uses no remote functions, so no query.batch exists to collide, and no kit release on its major past the quarantine is fixed',
		severity: 'moderate',
	},
];

const results = [];

for (const entry of ACCEPTED) {
	try {
		results.push({ entry, outcome: await entry.check(entry.ghsa) });
	} catch (error) {
		results.push({
			entry,
			outcome: {
				action: 'resolve the error above, then re-run — an unverifiable premise is not a held one',
				detail: `check could not run: ${error instanceof Error ? error.message : String(error)}`,
				holds: false,
			},
		});
	}
}

let expired = 0;

for (const { entry, outcome } of results) {
	const mark = outcome.holds ? '✓' : '✗';

	console.log(`${mark} ${entry.ghsa}  (${entry.severity})`);
	console.log(`    premise: ${entry.premise}`);
	console.log(`    checked: ${outcome.detail}`);

	if (!outcome.holds) {
		expired += 1;
		console.log(`    🔴 ACTION: ${outcome.action}`);
	}
}

console.log('');

if (expired > 0) {
	console.error(
		`✗ ${String(expired)} of ${String(ACCEPTED.length)} acceptance(s) no longer hold. Retire them from\n`
		+ '  `auditConfig.ignoreGhsas` in pnpm-workspace.yaml and from SECURITY.md, then re-run `pnpm audit`.',
	);
	process.exit(1);
}

console.log(
	`✓ all ${String(ACCEPTED.length)} acceptance(s) still hold. Update SECURITY.md's "Last reviewed" date.`,
);
