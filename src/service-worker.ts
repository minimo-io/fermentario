/// <reference lib="webworker" />
import { build, files, version } from '$service-worker';

const SHELL_CACHE = `fermentario-shell-${version}`;
const PAGE_CACHE = `fermentario-pages-${version}`;
const SHELL_URLS = [...build, ...files];

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)));
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys().then((keys) =>
			Promise.all(
				keys
					.filter((key) => key.startsWith('fermentario-') && key !== SHELL_CACHE && key !== PAGE_CACHE)
					.map((key) => caches.delete(key))
			)
		)
	);
});

self.addEventListener('fetch', (event) => {
	const request = event.request;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== self.location.origin) return;

	// APIs stay network-only. In particular, encrypted vault downloads are
	// copied to journal-scoped IndexedDB only by the app after a user selects one.
	if (url.pathname.startsWith('/api/')) return;

	if (request.mode === 'navigate') {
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
					return (await pages.match(request)) ?? (await pages.match('/')) ?? (await caches.match('/'));
				})
		);
		return;
	}

	event.respondWith(
		caches.match(request).then((cached) => {
			if (cached) return cached;
			return fetch(request).then((response) => {
				if (response.ok && SHELL_URLS.includes(url.pathname)) {
					const copy = response.clone();
					void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
				}
				return response;
			});
		})
	);
});
