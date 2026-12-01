/**
 * `urlState` — shareable-URL plumbing for every Vue dataset route.
 *
 * @remarks
 * Nothing here is dataset-specific — `startEngineUrlSync` is generic in the record type and the other
 * exports only ever touch a `?f` param — so it lives under `src/url/` and every dataset route shares it.
 *
 * The Vue port of the React `DatasetRoute` + `<UrlFormatToggle>` + `<CopyLinkButton>` URL-state
 * behavior, but framework-neutral: it drives the address bar through native `window.location` +
 * `history.replaceState` rather than a router API. The Svelte port uses `svelte/store`
 * `writable`/`derived` for the shared `urlFormat` state; here that becomes a module-level Vue `ref`
 * (read in templates as `urlFormat`, in script as `urlFormat.value`). The load-bearing
 * `startEngineUrlSync` logic — the `engine.core.subscribe` loop + the `asyncEngine`-aware
 * `exportConfig` reader — is plain TS and ported verbatim.
 *
 * The serializer is `@filter-enginez/examples-shared/link-serializer`'s, the one all seven apps share:
 * the framework-neutral tagged serializer from `@filter-enginez/url-state-router` (its `/serializers`
 * subpath, so no `react-router` is dragged in), whose `decode` also reads a link's wine origin rule in
 * the form every app commits. A tagged value
 * self-identifies its format (`<tag>~<payload>`) and `decode` auto-detects it, so a shared link keeps
 * working across a format switch — the same guarantee the React/Svelte toggle relies on.
 *
 * While a route's sync runs, its engine also follows the URL: Back, Forward, or an in-app navigation
 * to the same route with another `?f=` loads that state into the route's existing engine, in place,
 * through `@filter-enginez/examples-shared/url-state-follower` — what `<FilterEngineUrlSync>` does for
 * the React apps. The app's own writes report themselves to it, so they are never loaded back.
 *
 * @packageDocumentation
 */

import type { FilterEngineConfig } from '@filter-enginez/core';
import type { SignalsEngine } from '@filter-enginez/reactive-signals';

import { createLinkSerializer } from '@filter-enginez/examples-shared/link-serializer';
import { createUrlStateFollower, noteUrlStateWrite, readUrlStateParam } from '@filter-enginez/examples-shared/url-state-follower';
import { type BuiltInSerializerName } from '@filter-enginez/url-state-router/serializers';
import { ref } from 'vue';

/** The URL query key holding the encoded filter state (matches `<FilterEngineUrlSync>`'s default). */
const URL_STATE_PARAM = 'f';

/** `localStorage` key persisting the chosen format across sessions (mirrors the React store). */
const STORAGE_KEY = 'fe:url-format';

/** Debounce window (ms) for engine → URL writes — coalesces rapid filter-flicking into one write. */
const WRITE_DEBOUNCE_MS = 150;

/** The three shareable-URL serializer formats. */
export type UrlFormat = BuiltInSerializerName;

/** Short button labels per format. */
export const URL_FORMAT_LABELS: Record<UrlFormat, string> = {
	compact: 'Compact',
	'human-readable': 'Readable',
	'json-base64': 'Base64',
};

/** Toggle cycle order: readable → compact → base64 → readable. */
const CYCLE_ORDER: readonly UrlFormat[] = ['human-readable', 'compact', 'json-base64'];

/** Narrow an arbitrary stored string to a valid {@link UrlFormat}. */
function isUrlFormat(value: string | null): value is UrlFormat {
	return value === 'compact' || value === 'human-readable' || value === 'json-base64';
}

/** Read the persisted format on first load (defaults to human-readable; tolerant of storage denial). */
function readInitialFormat(): UrlFormat {
	if (typeof localStorage === 'undefined') {
		return 'human-readable';
	}
	try {
		const stored = localStorage.getItem(STORAGE_KEY);

		return isUrlFormat(stored) ? stored : 'human-readable';
	} catch {
		return 'human-readable';
	}
}

/** Persist the chosen format to `localStorage` (tolerant of storage denial). */
function persistFormat(format: UrlFormat): void {
	if (typeof localStorage === 'undefined') {
		return;
	}
	try {
		localStorage.setItem(STORAGE_KEY, format);
	} catch {
		// Storage unavailable/denied — the in-memory value still drives the session.
	}
}

/** The app-wide shareable-URL serializer format (persisted to `localStorage`). */
export const urlFormat = ref<UrlFormat>(readInitialFormat());

/**
 * The `?f` value currently in the address bar, or `null` when there is none worth carrying.
 *
 * @remarks
 * Exists because **`history.replaceState` fires no event.** Nothing in this app can observe the
 * parameter arriving, so a component that needs to react to filter state appearing in the URL has
 * no source to react to. React gets this for free from `useSearchParams`, because its sync goes
 * through the router; the SvelteKit, Angular and vanilla ports each grew the same store for the
 * same reason, in their own primitive.
 *
 * The header Compare button is the first consumer: it needs both WHETHER there is state (to decide
 * whether it is inert) and WHAT that state is (to build its href). Reading `window.location.search`
 * on click would satisfy neither — writes are debounced by {@link WRITE_DEBOUNCE_MS}, so a click
 * inside that window would find nothing and send the visitor to the comparison page with a preset instead of
 * their own filters.
 *
 * A plain `ref`, not `shallowRef`: the value is a string, so there is no object graph for Vue's deep
 * proxy to reach into and nothing of the `shallowRef` hazard that applies to holding the engine.
 */
export const serializedFilterState = ref<string | null>(null);

/** Advance to the next format in the cycle and return it (so callers can re-encode into it). */
export function cycleUrlFormat(): UrlFormat {
	const index = CYCLE_ORDER.indexOf(urlFormat.value);
	// The `?? 'human-readable'` satisfies `noUncheckedIndexedAccess`; the modulo keeps the index in range.
	const next = CYCLE_ORDER[(index + 1) % CYCLE_ORDER.length] ?? 'human-readable';

	urlFormat.value = next;
	persistFormat(next);

	return next;
}

/**
 * Read + deserialize the `?f` param into a config on initial load. Returns `null` when the param is
 * absent, malformed, or in SSR — callers leave the engine state unchanged in that case.
 *
 * @returns The decoded config, or `null`.
 */
export function readConfigFromUrl(): FilterEngineConfig | null {
	if (typeof window === 'undefined') {
		return null;
	}
	const serialized = new URLSearchParams(window.location.search).get(URL_STATE_PARAM);

	if (serialized === null || serialized === '') {
		serializedFilterState.value = null;

		return null;
	}
	try {
		// `decode` auto-detects the tag regardless of the current format setting.
		// The shared link serializer: it also reads a link's wine origin rule in the form every app
		// commits (`examples-shared/src/url/linkSerializer.ts`).
		const config = createLinkSerializer(urlFormat.value).decode(serialized);

		// Published only after a SUCCESSFUL decode, deliberately. A malformed `?f` is still a
		// parameter, and publishing it would let the Compare button offer to transport a state that
		// cannot be read at the other end — an inert button is the honest answer to a broken link.
		serializedFilterState.value = serialized;

		return config;
	} catch {
		serializedFilterState.value = null;

		return null;
	}
}

/**
 * Serialize a config into the `?f` param via native `history.replaceState` (no new history entry, so
 * filter changes don't pollute the back stack). No-op in SSR.
 *
 * @internal
 */
function writeConfigToUrl(config: FilterEngineConfig, format: UrlFormat): void {
	if (typeof window === 'undefined') {
		return;
	}
	const url = new URL(window.location.href);
	const serialized = createLinkSerializer(format).encode(config);

	url.searchParams.set(URL_STATE_PARAM, serialized);
	window.history.replaceState(window.history.state, '', url);
	noteUrlStateWrite(serialized);
	serializedFilterState.value = serialized;
}

/**
 * Re-encode the existing `?f` param into `nextFormat`, auto-detecting the old format's tag — so the
 * address bar updates the instant the user cycles the format, even with no engine change. No-op when
 * there's no param, in SSR, or when the current value isn't a tagged value we can re-encode.
 *
 * @param nextFormat - The format to re-encode the current param into.
 */
export function reEncodeUrlFormat(nextFormat: UrlFormat): void {
	if (typeof window === 'undefined') {
		return;
	}
	const url = new URL(window.location.href);
	const current = url.searchParams.get(URL_STATE_PARAM);

	if (current === null || current === '') {
		return;
	}
	const serializer = createLinkSerializer(nextFormat);

	try {
		const reEncoded = serializer.encode(serializer.decode(current));

		url.searchParams.set(URL_STATE_PARAM, reEncoded);
		window.history.replaceState(window.history.state, '', url);
		noteUrlStateWrite(reEncoded);
		serializedFilterState.value = reEncoded;
	} catch {
		// Current param isn't a tagged value we can re-encode — leave it as-is.
	}
}

/**
 * Start syncing engine state → URL: subscribe to the engine, debounce writes, and serialize
 * `exportConfig()` in the currently-selected format on each settle. Also start following the URL, so
 * Back, Forward and same-route navigations load their `?f=` into this engine in place. Returns an
 * unsubscribe. No-op in SSR (returns a no-op teardown).
 *
 * @param engine - The signals engine whose `.core` is subscribed + exported, and loaded on navigation.
 * @returns A teardown that clears the pending write + detaches the subscription and the follower.
 */
export function startEngineUrlSync<T>(engine: SignalsEngine<T>): () => void {
	if (typeof window === 'undefined') {
		return () => undefined;
	}
	// Reading the config differs by engine tier. The main-thread engine exports synchronously off
	// `.core`. The async (server / worker) engine's sync `.core` shim has NO sync `exportConfig` — it
	// throws `unsupported('exportConfig')` — so the config must be read from `asyncEngine.exportConfig()`
	// (async). Picking the reader up front keeps `/books` and `/real-estate` (no `asyncEngine`) on the
	// synchronous path while the worker-backed `/wine` engine syncs its URL through the async one.
	const { asyncEngine } = engine;
	const readConfig = async (): Promise<FilterEngineConfig> => {
		if (asyncEngine === undefined) {
			return engine.core.exportConfig();
		}
		const config = await asyncEngine.exportConfig();

		return config;
	};
	let timer: ReturnType<typeof setTimeout> | null = null;
	const off = engine.core.subscribe(() => {
		if (timer !== null) {
			clearTimeout(timer);
		}
		timer = setTimeout(() => {
			timer = null;
			void readConfig().then((config) => {
				writeConfigToUrl(config, urlFormat.value);
			});
		}, WRITE_DEBOUNCE_MS);
	});
	// URL → engine, for the life of the route: the route restored the engine from the URL it booted on,
	// and the follower loads every later `?f=` a navigation brings into this same engine.
	const follower = createUrlStateFollower({
		decode: (serialized) => createLinkSerializer(urlFormat.value).decode(serialized),
		engine: engine.core,
		onExternal: (serialized) => {
			serializedFilterState.value = serialized;
		},
		read: () => readUrlStateParam(),
	});

	return () => {
		if (timer !== null) {
			clearTimeout(timer);
		}
		off();
		follower.dispose();
	};
}
