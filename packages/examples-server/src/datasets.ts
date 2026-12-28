/**
 * The datasets this server-side demo can filter, loaded from `@filter-enginez/mock-data` via its
 * NODE-SAFE per-dataset subpaths.
 *
 * @remarks
 * Importing the mock-data ROOT barrel (or `/handlers`) would drag MSW — and therefore `localStorage`
 * — into the import graph and throw at module-eval in Node. The per-dataset subpaths
 * (`/books`, `/wine`) deliberately omit their handlers, so they are safe here. This is the whole
 * point of the demo: the same corpora + the same `FilterEngineConfig` objects that drive the browser
 * apps are consumed unchanged in a plain Node process.
 *
 * The server registers exactly the datasets its server-backed routes query: books (`/books-server`)
 * and wine (`/wine-server`). Real estate has no server-backed route, so it is not registered here; the
 * apps filter it in the browser.
 *
 * **Each corpus is loaded the first time something asks for it, never on import.** Importing a mock-data
 * subpath generates its 10,000 records, and this module is in the API Worker's bundle, whose startup
 * Cloudflare limits to one second of CPU: past it, the deploy is refused. So the subpaths are named only
 * in dynamic imports, which a bundler leaves unevaluated until they are called, and
 * `datasets.test.ts` checks that importing the Worker's entry point generates nothing.
 *
 * @packageDocumentation
 */

import { type FilterEngineConfig } from '@filter-enginez/core';

/** A dataset the demo can filter. */
export interface DatasetDescriptor {
	/** The canonical JSON filter-config shipped with the dataset (used when no config is supplied). */
	readonly defaultConfig: FilterEngineConfig;
	/** URL / CLI id, e.g. `books`. */
	readonly id: string;
	/** Human label. */
	readonly label: string;
	/** Plural record noun, e.g. `books`. */
	readonly recordNoun: string;
	/** The corpus to filter (the committed default tier). */
	readonly sourceData: readonly unknown[];
}

/** A lightweight dataset summary (no corpus) for listing endpoints. */
export interface DatasetSummary {
	readonly id: string;
	readonly label: string;
	readonly recordCount: number;
	readonly recordNoun: string;
}

/**
 * Raised when an unknown dataset id is requested.
 *
 * @remarks
 * Fields assigned in the body rather than declared as constructor parameter properties: the apps' build
 * step loads this module with Node's own type stripping (`scripts/prerender-routes.mjs`), which accepts
 * only erasable syntax.
 */
export class UnknownDatasetError extends Error {
	/** The id that was asked for. */
	public readonly requestedId: string;
	/** The ids there are. */
	public readonly availableIds: readonly string[];

	constructor(requestedId: string, availableIds: readonly string[]) {
		super(`Unknown dataset "${requestedId}". Available: ${availableIds.join(', ')}.`);
		this.name = 'UnknownDatasetError';
		this.requestedId = requestedId;
		this.availableIds = availableIds;
	}
}

/** A registered dataset: what is known of it before its corpus is loaded, and how to load the rest. */
interface DatasetRegistration extends Pick<DatasetDescriptor, 'id' | 'label' | 'recordNoun'> {
	/** Generate the corpus and derive its default config. */
	readonly load: () => Promise<Pick<DatasetDescriptor, 'defaultConfig' | 'sourceData'>>;
}

/** The datasets, in the order they are listed. */
const DATASETS: readonly DatasetRegistration[] = [
	{
		id: 'books',
		label: 'Books',
		load: async () => {
			const { books, getBooksFilterConfig } = await import('@filter-enginez/mock-data/books');

			return { defaultConfig: getBooksFilterConfig(), sourceData: books };
		},
		recordNoun: 'books',
	},
	{
		id: 'wine',
		label: 'Wine reviews',
		load: async () => {
			const { getWineFilterConfig, wines } = await import('@filter-enginez/mock-data/wine');

			return { defaultConfig: getWineFilterConfig(wines), sourceData: wines };
		},
		recordNoun: 'bottles',
	},
];

/**
 * The datasets loaded so far, by id.
 *
 * @remarks
 * Holds finished datasets rather than pending promises: a Worker must not make one request wait on a
 * promise another request started. Two first requests at once cost nothing extra, since the module
 * system evaluates each corpus module once.
 */
const loadedDatasets = new Map<string, DatasetDescriptor>();

/** Every dataset id the demo knows about. */
export function datasetIds(): readonly string[] {
	return DATASETS.map((dataset) => dataset.id);
}

/**
 * Look up a dataset by id, loading its corpus the first time.
 *
 * @param id - The dataset id.
 * @returns The dataset; the same object on every call.
 * @throws {@link UnknownDatasetError} when `id` is not registered.
 */
export async function getDataset(id: string): Promise<DatasetDescriptor> {
	const loaded = loadedDatasets.get(id);

	if (loaded !== undefined) {
		return loaded;
	}

	const registration = DATASETS.find((candidate) => candidate.id === id);

	if (registration === undefined) {
		throw new UnknownDatasetError(id, datasetIds());
	}

	const { defaultConfig, sourceData } = await registration.load();
	const dataset: DatasetDescriptor = {
		defaultConfig,
		id: registration.id,
		label: registration.label,
		recordNoun: registration.recordNoun,
		sourceData,
	};

	loadedDatasets.set(id, dataset);

	return dataset;
}

/** Summaries of every dataset (for the CLI `--list` and the HTTP `GET /datasets`). Loads them all, to count them. */
export async function listDatasets(): Promise<readonly DatasetSummary[]> {
	const summaries: DatasetSummary[] = [];

	for (const datasetId of datasetIds()) {
		const { id, label, recordNoun, sourceData } = await getDataset(datasetId);

		summaries.push({ id, label, recordCount: sourceData.length, recordNoun });
	}

	return summaries;
}
