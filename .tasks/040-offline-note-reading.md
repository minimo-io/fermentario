Status: [IN_PROGRESS]

# Offline note reading and availability

## Context

The PWA caches visited pages and app assets, but note APIs stay network-only.
Readers need a small, journal-scoped copy of selected notes and comments in the
current browser.

## Requirements

- Save notes linked in the Slogan, the Mantra note, up to 100 Featured notes,
  and the ten newest non-featured notes.
- Store note data in IndexedDB, scoped to the active journal and browser.
- Keep offline copies read-only. Save note text and comments, not cover images.
- Show an on-demand explanation from the existing Offline banner. Include
  saved groups, last sync, and offline limits. Do not open it automatically.
- Keep API responses network-only. Use an offline route fallback for saved
  note copies without caching every API response.

## Acceptance criteria

- The selected groups sync online and deduplicate their note IDs.
- Cached note detail and comments open offline; uncached note routes show an
  actionable fallback.
- Offline note views expose no note or comment write actions.
- The availability dialog reports saved groups, sync time, storage scope, and
  offline limits.
- `pnpm run check`, `pnpm run build`, `pnpm test`, and `GET /` pass in order.

## Progress

- 2026-12-11: Started the IndexedDB pack, route fallbacks, read-only views, and
  availability dialog. Next: finish service-worker/offline behavior, update
  design and lessons-learned docs, then run the required gates.
- 2026-12-11: Added the journal-keyed IndexedDB pack, note/comment sync,
  client-side route fallbacks, read-only note views, and the Offline-banner
  dialog. The service worker still bypasses API routes. Next: run checks and
  verify offline navigation in a connected browser.
- 2026-12-11: `pnpm run check` passed with 0 errors and warnings; build passed
  and `build/index.js` exists; smoke passed 272/272 after recording the dialog's
  hidden SSR placeholder; `GET /` returned 200. The paired browser is offline,
  so offline navigation and the need for a service-worker fallback change are
  not verified. Next: reconnect the browser, test cached and uncached note
  routes, then finish this task.
- 2026-12-11: The shared final gates passed again: check (0 errors, 0 warnings),
  build (`build/index.js` exists), smoke (279/279), and `/` returned 200. Offline
  cached/uncached navigation remains unverified because the paired browser is
  still unavailable; keep this task in progress.
