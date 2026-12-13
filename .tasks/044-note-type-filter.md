Status: [DONE]

# Add a note-type multiselect filter to the notes timeline

## Context

`/admin/notes` carries Published and Important filter pills next to the
"N notes loaded" count. Both pills are URL-backed (`published=only`,
`important=only`), reload the same list through the shared `NotePager`, and
update pagination, so the filter never depends on what was already loaded.
Notes now have three types: normal (`note`), writing ideas (`writing`), and
essays (`essay`). Add a small type multiselect beside those pills.

## Requirements

- Add a small Type selector next to the Published and Important pills on
  `/admin/notes`. It offers Normal note, Writing idea, and Essay as checkboxes.
- All three types selected means no filter. Any subset filters server-side:
  the timeline query carries the chosen kinds, so pagination covers the whole
  filtered journal, not only the loaded page.
- Keep the selection in the URL (`types=essay,writing`) so back/forward and
  reload keep it, like the existing pills. Removing the last selected type
  resets to all types.
- Filtering applies to the main timeline only. The Featured section above it
  is unchanged, matching the Published and Important pills.
- Comments follow their parent note's kind, matching how the Published and
  Important filters treat comment rows.
- Work offline too: the saved offline timeline applies the same kind filter.
- Invalid or empty `types` values in the API mean no kind filter.

## Acceptance criteria

- Opening the selector and unchecking Essay removes essays from the list and
  from later pages; rechecking restores them without a full reload.
- The pill reads as active when a subset is selected, and the URL carries
  `types=...` only while a subset is selected.
- Published and Important filters compose with the type filter.
- Invalid `types` values never error and never hide everything.
- `pnpm run check`, `pnpm run build` (with `build/index.js` present),
  `pnpm test`, and `GET /` pass in order.

## Progress

- 2026-12-11: Started. Next: extend the timeline query and pager with kinds,
  then add the selector beside the existing pills.
- 2026-12-11: Added the Type pill beside Published and Important on
  `/admin/notes`: a checkbox panel (Normal note, Writing idea, Essay) with the
  standard slide and chevron motion, closing on Escape or an outside pointer.
  The selection rides the URL (`types=...`), the route load, the timeline
  query (notes and their comments), the shared pager (page key, merge filter,
  load-more), and the offline copy. All kinds selected carries no parameter;
  unchecking the last type resets to all. Focused tests pass (4/4). Smoke
  covers `types=essay`, a two-kind subset, an invalid value, and gains three
  checks. Verified with `pnpm run check` (0 errors, 0 warnings),
  `pnpm run build` (`build/index.js` exists), `pnpm test` (296/296), and
  `GET /` (200), in order. Done.
