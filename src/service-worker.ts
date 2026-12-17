/// <reference lib="webworker" />
import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
const SHELL_CACHE = `fermentario-shell-${version}`;
const PAGE_CACHE = `fermentario-pages-${version}`;
const SHELL_URLS = [...build, ...files];
// `build` is empty under `vite dev`, where the app really runs. Dev modules
// (`/node_modules/.vite/deps`, `/src`, `/@vite`...) carry changing `?v=` hashes,
// so they use network-first: always fresh online, last copy when the server is gone.
const IS_DEV = build.length === 0;

/** How long a navigation or module may wait for a silent server before the
 *  cached copy is used. A refused connection fails at once; this covers a
 *  server that is unreachable but not refusing (for example, Tailscale down). */
const NETWORK_TIMEOUT_MS = 3000;
/** After one failure, skip the network for a while so every module of a page
 *  does not wait for its own timeout. */
const SERVER_DOWN_MS = 10_000;
let serverDownUntil = 0;

function fetchWithTimeout(request: Request): Promise<Response> {
	if (Date.now() < serverDownUntil) return Promise.reject(new Error('server down'));
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			serverDownUntil = Date.now() + SERVER_DOWN_MS;
			reject(new Error('timeout'));
		}, NETWORK_TIMEOUT_MS);
		fetch(request).then(
			(response) => {
				clearTimeout(timer);
				serverDownUntil = 0;
				resolve(response);
			},
			(error) => {
				clearTimeout(timer);
				serverDownUntil = Date.now() + SERVER_DOWN_MS;
				reject(error);
			}
		);
	});
}

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(SHELL_CACHE)
			.then((cache) => cache.addAll(SHELL_URLS))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys
						.filter((key) => key.startsWith('fermentario-') && key !== SHELL_CACHE && key !== PAGE_CACHE)
						.map((key) => caches.delete(key))
				)
			)
			.then(() => sw.clients.claim())
	);
});

async function putInCache(cacheName: string, request: Request, response: Response) {
	// Only complete, successful, non-redirected answers are safe to replay.
	if (response.status !== 200 || response.redirected) return;
	const cache = await caches.open(cacheName);
	await cache.put(request, response);
}

/** Last good copy of a request: exact URL first, then ignoring the query string
 *  (a dev `?v=` hash can change between visits). */
async function cachedCopy(request: Request): Promise<Response | undefined> {
	return (
		(await caches.match(request)) ??
		(await caches.match(request, { ignoreSearch: true })) ??
		undefined
	);
}

sw.addEventListener('fetch', (event) => {
	const request = event.request;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== sw.location.origin) return;

	// APIs stay network-only. In particular, encrypted vault downloads are
	// copied to journal-scoped IndexedDB only by the app after a user selects one.
	if (url.pathname.startsWith('/api/')) return;
	// Never touch Range requests (media) or the dev server's own sockets/pings.
	if (request.headers.has('range') || url.pathname.startsWith('/@vite/ping')) return;

	if (request.mode === 'navigate') {
		event.respondWith(
			fetchWithTimeout(request)
				.then(async (response) => {
					const copy = response.clone();
					event.waitUntil(
						(async () => {
							await putInCache(PAGE_CACHE, request, copy.clone());
							if (url.pathname === '/') await putInCache(PAGE_CACHE, new Request('/'), copy);
						})()
					);
					return response;
				})
				.catch(async () => {
					const pages = await caches.open(PAGE_CACHE);
					return (
						(await pages.match(request)) ??
						(await pages.match(url.pathname)) ??
						(await pages.match('/admin/notes')) ??
						(await pages.match('/')) ??
						(await caches.match('/')) ??
						Response.error()
					);
				})
		);
		return;
	}

	if (IS_DEV) {
		event.respondWith(
			fetchWithTimeout(request)
				.then((response) => {
					event.waitUntil(putInCache(SHELL_CACHE, request, response.clone()));
					return response;
				})
				.catch(async () => (await cachedCopy(request)) ?? Response.error())
		);
		return;
	}

	event.respondWith(
		caches.match(request).then((cached) => {
			if (cached) return cached;
			return fetch(request)
				.then((response) => {
					if (response.ok && SHELL_URLS.includes(url.pathname)) {
						const copy = response.clone();
						void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
					}
					return response;
				})
				.catch(() => Response.error());
		})
	);
});
