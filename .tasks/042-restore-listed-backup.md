Status: [DONE]

# Restore a listed journal backup

## Context

The database backup panel lists downloadable snapshots, but restoring one
requires downloading it and uploading it again. Add a direct restore action to
each listed backup.

## Requirements

- Add a Restore action to each listed backup.
- Require a separate confirmation that names the selected backup and warns that
  it replaces the active journal.
- Restore the selected journal-scoped backup through the existing validation
  and restore core.
- Mark a backup after a successful restore so the list shows “Used once to
  restore”. Keep the marker outside the database being replaced.
- Keep the existing upload restore path unchanged.

## Acceptance criteria

- Canceling the confirmation does not change the active journal.
- Confirming restores only the selected backup and records its use.
- The list shows the use marker after refresh and after the journal data changes.
- Invalid or missing backup names cannot access files outside the active
  journal's backup directory.
- `pnpm run check`, `pnpm run build`, `pnpm test`, and `GET /` pass in order.

## Progress

- 2026-12-11: Started after inspecting the backup API and existing restore core.
  Next: add a journal-scoped restore route and persistent usage marker, then
  connect the row action to the existing confirmation pattern and verify restore
  behavior in the smoke fixture.
- 2026-12-11: Added the journal-scoped restore route, registry-backed usage
  marker, row action and confirmation. The smoke fixture restores an actual
  selected snapshot and verifies its data and marker; focused backup tests pass.
  Next: review the regenerated baseline, run the final gates, and finish task
  notes.
- 2026-12-11: Reviewed the baseline and verified the change with
  `pnpm run check` (0 errors, 0 warnings), `pnpm run build`
  (`build/index.js` exists), `pnpm test` (286/286), and `GET /` (200), in order.
  Done.
