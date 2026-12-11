Status: [DONE]

# Add a Writing list to the Library

## Context

The Library at `/tools/library` has a Reading list. Add a similar list for short
writing ideas, stored as a distinct note type so each idea also appears in the
notes feed.

## Requirements

- Add a Writing list below the Reading list and an action to create an item.
- The create dialog accepts an optional title and required idea text.
- If the title is empty, use the first paragraph of the idea as a concise title,
  capped at 60 characters.
- Show writing notes in the notes feed with a distinct left border, separate
  from the emerald comment border.
- Store the type in the journal and preserve it through backup restore.

## Acceptance criteria

- New writing items appear in the Library list and notes feed.
- Existing notes remain ordinary notes and retain their current behavior.
- A missing title uses a concise first-paragraph fallback. Older generated
  titles display using the same shorter limit.
- The new type survives migration and backup restore.
- `pnpm run check`, `pnpm run build`, `pnpm test`, and `GET /` pass in order.

## Progress

- 2026-12-11: Started after confirming the Library and timeline use the shared
  notes API. Next: add a journal-backed type and create flow, then verify the
  migration, restore path, and UI.
- 2026-12-11: Added the writing list and `kind: writing` notes, including title
  fallback, timeline styling, migration and restore support. The restore smoke
  check caught that the title also needed copying; fixed and covered it. The
  focused tests passed, the baseline is updated and reviewed, all four gates
  passed in order, and `/` returned 200. Done.
- 2026-12-11: Adjusted the fallback after clarification: blank titles use the
  first paragraph as a concise 60-character title. The list shortens older
  generated titles too and keeps custom titles. API smoke coverage verifies
  both blank-title fallback and explicit-title cases.
