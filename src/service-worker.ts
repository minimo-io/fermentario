/// <reference lib="webworker" />
import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
const SHELL_CACHE = `fermentario-shell-${version}`;
const PAGE_CACHE = `fermentario-pages-${version}`;
const SHELL_URLS = [...build, ...files];
const IS_DEV = build.length === 0;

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
						.filter(
							(key) =>
								key.startsWith('fermentario-') &&
								key !== SHELL_CACHE &&
								(IS_DEV || key !== PAGE_CACHE)
						)
						.map((key) => caches.delete(key))
				)
			)
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const request = event.request;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== sw.location.origin) return;

	// APIs stay network-only. In particular, encrypted vault downloads are
	// copied to journal-scoped IndexedDB only by the app after a user selects one.
	if (url.pathname.startsWith('/api/')) return;

	// Never intercept Vite dev modules or HMR endpoints; their ?v= hashes change
	// across restarts and dependency re-optimization.
	if (
		url.pathname.startsWith('/node_modules/') ||
		url.pathname.startsWith('/@') ||
		url.pathname.startsWith('/src/') ||
		url.pathname.startsWith('/.svelte-kit/')
	) {
		return;
	}

	if (request.mode === 'navigate') {
		if (IS_DEV) return;
		event.respondWith(
			fetch(request)
				.then(async (response) => {
					if (response.ok) {
						const pages = await caches.open(PAGE_CACHE);
						await pages.put(request, response.clone());
						if (url.pathname === '/') {
							await pages.put('/', response.clone());
						}
					}
					return response;
				})
				.catch(async () => {
					const pages = await caches.open(PAGE_CACHE);
					return (
						(await pages.match(request)) ??
						(await pages.match('/')) ??
						(await caches.match('/')) ??
						Response.error()
					);
				})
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
