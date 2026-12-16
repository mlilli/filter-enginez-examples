/**
 * No page carries an analytics beacon of its own: Cloudflare adds exactly one to every page it serves.
 *
 * @remarks
 * Web Analytics is turned on for the zone, so Cloudflare writes its beacon script into every HTML
 * response on every host, and the beacon reports to the host's own `/cdn-cgi/rum`. A beacon written
 * into a page's source as well would load twice and count every visit twice, and nothing would fail:
 * the pages work, the numbers are just wrong. So no source file may name the beacon. The launch script
 * that ships a change to a page's head also counts the beacons on the live pages, which is where the
 * one Cloudflare adds can be seen.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isBinaryPath, REPO_ROOT, walkRepoFiles } from './support/repoFiles.js';

/** What a beacon written into a page would contain: its host or its file. */
const BEACON = /cloudflareinsights\.com|beacon\.min\.js/u;

describe('the analytics beacon', () => {
	it('is written into no page, template or component: Cloudflare adds the one each page carries', () => {
		const offenders = walkRepoFiles(join(REPO_ROOT, 'packages'))
			.filter((path) => !isBinaryPath(path))
			.filter((path) => BEACON.test(readFileSync(path, 'utf8')))
			.map((path) => relative(REPO_ROOT, path));

		expect(offenders).toEqual([]);
	});
});
