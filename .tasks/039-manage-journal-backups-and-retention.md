Status: [DONE]

# Manage journal backups and retention

## Context

The Database settings panel offers database export and restore. The server
already creates migration backups, but it does not list backups or let the user
control retention or scheduled backups.

## Requirements

- Show the latest stored backups in Database settings, with date, type, size,
  and a download action.
- Allow the user to create a backup now.
- Configure automatic backup and retention for the active journal.
- Keep automatic backups off by default, use a default retention of five, and
  cap retention at a safe maximum.
- Run scheduled backups on the server and persist schedule state across restart.
- Apply retention to manual, automatic, and migration backups.
- Store only backup settings and timestamps outside the journal data; keep
  backup settings out of exported/restored journal content.
- Protect backup files with restrictive filesystem permissions and explain that
  backup files are local and contain private journal data.
- Preserve the user's running service and existing local changes.

## Acceptance criteria

- The Database tab lists recent backups and supports creating and downloading a
  snapshot.
- Automatic backups are opt-in, use a clear configurable cadence, and continue
  after server restarts without duplicate overlapping runs.
- Retention accepts only bounded values, is applied immediately when lowered,
  and removes only excess backup files.
- Backup metadata and configuration do not expose filesystem paths or note
  content through the API.
- Tests cover setting validation, retention ordering, backup metadata, and
  scheduling behavior.
- Required checks pass, including the web smoke test and HTTP 200 from `/`.
- The service remains running.

## Progress

- 2026-12-08: Started after inspecting the Database panel and journal store.
  Existing backups are SQLite snapshots in `data/backups/<journal-id>` and
  migration retention is hard-coded to five. Next: implement a small registry-
  stored configuration, bounded list/create/download endpoints, and a server
  scheduler; keep automatic backups disabled by default.
- 2026-12-08: Added the Database settings backup list, manual snapshot and
  downloads, opt-in daily/weekly scheduling, bounded retention (default five,
  maximum 20), private file permissions, and registry-backed schedule state.
  Migration and legacy-import backups now use the same retention path. Tests
  cover snapshots, permissions, pruning, validation and scheduling; web smoke
  covers the API flow. `pnpm run check`, `pnpm run build` (`build/index.js`
  exists), `pnpm test` (270/270), targeted backup tests (3/3), `GET /` (200),
  and `git diff --check` pass. The dev server remains running.
