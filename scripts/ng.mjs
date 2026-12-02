#!/usr/bin/env node
/**
 * `ng` — run the Angular CLI with the CARTO basemap key defined, as the Vite apps' configs define it.
 *
 *     node ../../scripts/ng.mjs build      # examples-angular's `build`
 *     node ../../scripts/ng.mjs serve      # its `dev`
 *
 * @remarks
 * Angular's `define` lives in `angular.json`, which cannot read the environment, so the key the map's
 * tiles are requested with (`lib/basemap-key.mjs`) is added on the command line, where the Angular CLI
 * merges it with the `define` entries `angular.json` already holds. Every other argument is passed through.
 *
 * @packageDocumentation
 */

import { spawnSync } from 'node:child_process';

import { basemapKeyDefine } from './lib/basemap-key.mjs';

const defines = Object.entries(basemapKeyDefine()).flatMap(([name, value]) => ['--define', `${name}=${value}`]);
const [command, ...rest] = process.argv.slice(2);

if (command === undefined) {
	console.error('✗ ng.mjs: usage: node ng.mjs <ng command> [arguments]');
	process.exit(1);
}

const result = spawnSync('ng', [command, ...defines, ...rest], { shell: false, stdio: 'inherit' });

process.exit(result.status ?? 1);
