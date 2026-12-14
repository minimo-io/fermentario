Status: [DONE]

# Rename Slogan to Mantra and remove the Mantra note feature

## Context

The admin header has a collapsible section titled "Slogan" that shows the
reminder text. Inside the card (and its full-screen view) sits a separate
"Mantra" button that opens a configured note. Settings → General also has a
Mantra note picker beside the slogan text. The user links notes from the
slogan text itself with `[[...]]`, so the separate Mantra note is redundant.

## Requirements

- Rename the collapsible header section from Slogan to Mantra. Keep its
  storage key so the collapsed choice survives.
- Remove the Mantra button from the card and from the full-screen view.
- Remove the Mantra note picker from Settings → General and delete the
  picker component.
- Drop `mantraNoteId` from `AdminConfig` and from the admin config API.
  Keep the `mantra_note_id` database column dormant: no migration, and
  existing backups still restore.
- Stop populating the offline pack's mantra group and remove its row from
  the offline info modal.
- Keep the slogan text, its settings label, and `[[` note linking unchanged.

## Acceptance criteria

- The header section reads "Mantra" and still collapses with its saved state.
- No Mantra button appears on the card or the full-screen view.
- Settings → General shows only the slogan text for the reminder; saving
  changes only the text.
- `GET`/`PUT /api/config/admin` no longer expose or require `mantraNoteId`.
- A backup taken before this change still restores.
- `pnpm run check`, `pnpm run build` (with `build/index.js` present),
  `pnpm test`, and `GET /` pass in order.

## Progress

- 2026-12-14: Started after the user approved the plan, including keeping the
  database column dormant instead of migrating it away.
- 2026-12-14: Renamed the collapsible header to Mantra (storage key kept),
  removed both Mantra buttons, deleted the Settings picker component and its
  wiring, dropped `mantraNoteId` from `AdminConfig` and the admin config API,
  and stopped populating the offline mantra group. The database column stays
  dormant and restore still copies it. Verified with `pnpm run check`
  (0 errors, 0 warnings), `pnpm run build` (`build/index.js` exists),
  `pnpm test` (296/296), and `GET /` (200), in order. Done.
