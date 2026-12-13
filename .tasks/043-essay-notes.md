Status: [DONE]

# Add an Essay note type

## Context

Notes have two types today: normal notes and writing ideas (`kind: writing`),
which show a violet left border and a Writing idea pill in the timeline. Add a
third type, essay. Essays show a pink left border and an Essay pill in the
timeline. The user picks the type when creating a note and when editing one, in
the existing details sections.

## Requirements

- Add `essay` as a third note kind. No migration: the `kind` column is free
  `TEXT` with no `CHECK`, and the kind index already exists.
- Accept `kind: "essay"` in `POST /api/notes` and filter by it in
  `GET /api/notes?kind=essay`. Invalid kinds still return 400.
- Accept `kind` in `PATCH /api/notes/[id]` so the type can change after creation,
  in both the flags-only path and the content path. Invalid kinds return 400.
- Essays get no first-paragraph title fallback. That stays writing-only.
- Show essays in the timeline with a pink left border and an Essay pill.
  Writing ideas keep the violet border and pill.
- Add a Normal / Writing idea / Essay selector to the details section of the
  new-note modal and to the details section of the note editor page. The
  selection persists in the new-note draft and is sent on save.
- The Library Writing list stays `kind=writing` only. Essays appear in the feed;
  they get no Library list in this task.
- Restore keeps its current behavior: it already copies the `kind` column, so
  essays survive a restore. Verify this in the smoke test.

## Acceptance criteria

- A note created as an essay stores `kind: "essay"`, appears only under
  `kind=essay` filtering, and shows the pink border and Essay pill.
- Changing a note's kind in the edit details saves through `PATCH` and updates
  the timeline border and pill without touching content, title, or tags.
- Invalid kinds are rejected on create and on PATCH.
- Normal and writing notes behave exactly as before, including the writing
  title fallback and the Library Writing list.
- An essay survives backup restore with its kind intact.
- `pnpm run check`, `pnpm run build` (with `build/index.js` present), `pnpm test`,
  and `GET /` pass in order.

## Progress

- 2026-12-11: Started after the user approved the plan: purple-500 border for
  essays, no Library Essays list, no title fallback for essays. Next: add the
  `essay` kind to the journal and API, then the timeline treatment and the two
  details-section selectors.
- 2026-12-11: Added the `essay` kind end to end: journal mapping and
  `setNoteKind`, create/filter/PATCH support with 400 on invalid kinds, the
  purple border and Essay pill in the timeline, and a Normal / Writing idea /
  Essay selector in the new-note modal details and the note editor details
  (draft-backed in both). Focused tests pass (3/3). The smoke baseline gained
  seven essay checks, including kind changes, invalid-kind PATCH, and restore.
  Verified with `pnpm run check` (0 errors, 0 warnings), `pnpm run build`
  (`build/index.js` exists), `pnpm test` (293/293), and `GET /` (200), in order.
  Done.
- 2026-12-11: Changed the essay color from purple to pink. Purple sat too close
  to the violet used for writing ideas, so essays now use a pink-500 border and
  pill.
