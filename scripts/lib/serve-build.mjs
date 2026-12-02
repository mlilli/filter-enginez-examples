/**
 * Serve a finished build the way its Workers host does, for the build steps that open it in a browser
 * (`../prerender-routes.mjs`, `../prerender-docs.mjs`).
 *
 * @remarks
 * A path answers with its file, or its `.html` file (Workers static assets' default `html_handling`), and
 * any other path with the nearest `404.html` and status 404 (`not_found_handling: "404-page"`). For a
 * demo app, `/api/*` is answered in-process by examples-server's handler, so a server-backed route boots
 * as it does deployed; the documentation site has no API, and `/api` is one of its pages. On `127.0.0.1`,
 * on a port the system picks.
 *
 * @packageDocumentation
 */

import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

import { REPO_ROOT } from './route-shells.mjs';
import { importTypeScript } from './typescript-source.mjs';

/** Content types for the files a build holds. */
const CONTENT_TYPES = new Map([
	['.css', 'text/css'],
	['.html', 'text/html; charset=utf-8'],
	['.ico', 'image/x-icon'],
	['.js', 'text/javascript'],
	['.json', 'application/json'],
	['.mjs', 'text/javascript'],
	['.png', 'image/png'],
	['.svg', 'image/svg+xml'],
	['.wasm', 'application/wasm'],
	['.webmanifest', 'application/manifest+json'],
	['.woff2', 'font/woff2'],
]);

/**
 * Serve a build the way its Workers host does, with `/api/*` answered by examples-server's handler.
 *
 * @param {readonly string[]} directories - Where its files are, searched in order (the HTML pages may sit
 *   apart from the assets, as SvelteKit's do before its adapter merges them).
 * @param {{ readonly isApiServed?: boolean }} [options] - `isApiServed: false` serves `/api` from the
 *   files like any other path (the documentation site).
 * @returns {Promise<{ origin: string, close: () => Promise<void> }>} Its origin and a way to stop it.
 */
export async function serveBuild(directories, { isApiServed = true } = {}) {
	const { handleRequest } = /** @type {{ handleRequest: (method: string, path: string, body: string | undefined) => Promise<{ body: unknown, status: number }> }} */ (
		await importTypeScript(join(REPO_ROOT, 'packages/examples-server/src/requestHandler.ts'))
	);
	const server = createServer((request, response) => {
		const { pathname } = new URL(request.url ?? '/', 'http://build.invalid');

		if (isApiServed && (pathname === '/api' || pathname.startsWith('/api/'))) {
			const chunks = /** @type {Buffer[]} */ ([]);

			request.on('data', (chunk) => chunks.push(chunk));
			request.on('end', () => {
				const body = request.method === 'POST' ? Buffer.concat(chunks).toString('utf8') : undefined;

				void handleRequest(request.method ?? 'GET', pathname.slice('/api'.length) || '/', body).then(({ body: payload, status }) => {
					response.writeHead(status, { 'content-type': 'application/json' });
					response.end(JSON.stringify(payload));
				});
			});

			return;
		}

		const candidates = directories.flatMap((directory) =>
			pathname.endsWith('/') ? [join(directory, pathname, 'index.html')] : [join(directory, pathname), join(directory, `${pathname}.html`)],
		);
		let status = 200;
		let file = candidates.find((candidate) => {
			try {
				return readFileSync(candidate).length >= 0;
			} catch {
				return false;
			}
		});

		if (file === undefined) {
			status = 404;
			file = directories.map((directory) => join(directory, '404.html')).find((candidate) => existsSync(candidate));
		}
		if (file === undefined) {
			response.writeHead(404, { 'content-type': 'text/plain' });
			response.end('Not found');

			return;
		}
		response.writeHead(status, { 'content-type': CONTENT_TYPES.get(extname(file)) ?? 'application/octet-stream' });
		response.end(readFileSync(file));
	});

	await new Promise((done) => {
		server.listen(0, '127.0.0.1', () => {
			done(undefined);
		});
	});

	const address = server.address();

	if (address === null || typeof address === 'string') {
		throw new Error('the build server has no port');
	}

	return {
		close: async () =>
			new Promise((done) => {
				server.close(() => {
					done(undefined);
				});
			}),
		origin: `http://127.0.0.1:${String(address.port)}`,
	};
}
