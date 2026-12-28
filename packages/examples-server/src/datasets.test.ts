/**
 * Unit tests for the dataset registry (`datasets.ts`), above all for when a corpus is generated.
 *
 * @remarks
 * Generating a corpus takes long enough that doing it while the API Worker starts can pass Cloudflare's
 * one-second startup limit, and a deploy is then refused. The mock-data modules are replaced by
 * themselves behind a recorder, which runs when something first imports them, so the first test sees
 * whatever the Worker's entry point pulls in, however indirectly. The tests share one module instance
 * and run in order.
 *
 * @packageDocumentation
 */

import { describe, expect, it, vi } from 'vitest';

import * as workerEntry from './cloudflareWorker.js';
import { datasetIds, getDataset, listDatasets, UnknownDatasetError } from './datasets.js';

/** The corpus modules evaluated so far, in order. */
const { evaluated } = vi.hoisted(() => ({ evaluated: [] as string[] }));

vi.mock('@filter-enginez/mock-data/books', async (importOriginal) => {
	evaluated.push('books');

	return importOriginal();
});
vi.mock('@filter-enginez/mock-data/wine', async (importOriginal) => {
	evaluated.push('wine');

	return importOriginal();
});

/**
 * Send a request to the Worker, with assets that answer everything with an empty page.
 *
 * @param path - The path.
 * @param init - The request's options.
 * @returns The response.
 */
async function fetchFromWorker(path: string, init?: RequestInit): Promise<Response> {
	return workerEntry.default.fetch(new Request(`https://vanilla.filterenginez.com${path}`, init), {
		ASSETS: { fetch: async () => Promise.resolve(new Response('')) },
	});
}

describe('when a corpus is generated', () => {
	it('is not while the Worker starts, nor for a request that needs none', async () => {
		expect((await fetchFromWorker('/api/health')).status).toBe(200);
		expect((await fetchFromWorker('/wine')).status).toBe(200);
		expect((await fetchFromWorker('/wine-server')).status).toBe(200);
		expect(datasetIds()).toEqual(['books', 'wine']);
		expect(evaluated).toEqual([]);
	});

	it('is on the first query of its own dataset, and no other', async () => {
		const response = await fetchFromWorker('/api/query', {
			body: JSON.stringify({ config: { rules: [], version: 1 }, dataset: 'wine', limit: 0, query: {} }),
			method: 'POST',
		});

		expect(response.status).toBe(200);
		expect(evaluated).toEqual(['wine']);
	});
});

describe('getDataset', () => {
	it.each(datasetIds())('returns the same loaded %s dataset every time', async (datasetId) => {
		const dataset = await getDataset(datasetId);

		expect(dataset.id).toBe(datasetId);
		expect(dataset.sourceData.length).toBeGreaterThan(0);
		expect(dataset.defaultConfig.rules.length).toBeGreaterThan(0);
		expect(await getDataset(datasetId)).toBe(dataset);
	});

	it('rejects an unregistered id, naming the ids there are', async () => {
		await expect(getDataset('nope')).rejects.toThrow(new UnknownDatasetError('nope', datasetIds()));
	});
});

describe('listDatasets', () => {
	it('summarizes every dataset in registry order, with its record count', async () => {
		const summaries = await listDatasets();

		expect(summaries.map(({ id }) => id)).toEqual(datasetIds());
		for (const { id, recordCount } of summaries) {
			expect(recordCount).toBe((await getDataset(id)).sourceData.length);
		}
	});
});
