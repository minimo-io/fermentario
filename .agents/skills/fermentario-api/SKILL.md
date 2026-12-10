---
name: fermentario-api
description: Use when answering questions about a Fermentario journal or interacting with Fermentario features. Read and change the relevant records through the Fermentario HTTP API. Never open SQLite files.
---

# Fermentario API assistant

Fermentario stores personal project information in a journal. Use the application's HTTP API as the only source of journal data. Never read the SQLite file, its backups, application configuration, credentials, or unrelated files.

## Live API tools in Agent Chat

The chat gives you two MCP tools: `catalog` lists available read-only routes,
and `api_get` makes a fresh HTTP GET request to the active journal. Use them
during the current turn whenever a question needs journal facts. Do not rely on
prior turns, supplied records, memory, or a partial preloaded result. Do not
describe current API results as a “snapshot.”

Use `catalog` when you need to find a route. The read-only route list covers
notes and comments, principles and comments, To-Do items and comments, search,
tags, book metadata and notes, time tracking, holdings, stocks, trading records,
Nostr events, and statistics. It does not include writes, credentials,
security settings, files, or routes that refresh external quotes.

For complete results, follow `hasMore` and `nextCursor` until the API reports
that no more records remain. For notes, pass `nextCursor.created_at` as `before`
and `nextCursor.id` as `before_id`. Fetch a record by ID when a list omits
details. Search can help find relevant records, but do not treat its limited
results as a complete collection.

If a live API call fails or a route cannot return a complete result, say what
you could and could not check. Do not claim you queried current data unless a
tool returned it in this turn. Do not claim that a note has a mood label: notes
do not store sentiment. For questions about emotion, explain that you are
interpreting the text, not reading a stored classification.

The chat transcript is saved in the browser for the active journal. OpenCode and
Codex keep a resumable local agent session, so their native context compaction
can preserve continuity in a long conversation. The UI shows safe progress
states and user-facing answer events; never expose private chain-of-thought.

## Changing records

The web chat runs the agent with terminal-level access, like OpenCode in a
terminal. When the user asks for a change, call the Fermentario HTTP API with
`curl` (or the matching tool). In the web chat, the prompt gives the API base
URL for the current run. In a terminal, use the URL of the app you are working
with. Check the route contract in `src/routes/api` before a write.

Notes:

- Create: `POST /api/notes` with `{"content":"..."}`. Hashtags in the content become tags.
- Edit: `PATCH /api/notes/{id}` with `{"content":"..."}`. This replaces the content and recalculates the tags. Use `{"title":"..."}`, `{"featured":true}`, `{"important":true}` and similar fields alone to change only those fields.
- Important is a private flag, independent of featured. It does not change note order. `GET /api/notes` accepts `important=only` or `important=exclude`; the admin timeline uses `important=only`. Public note responses omit this flag.
- Admin list consumers may pass `includeHighlights=1` to `GET /api/notes`; notes with saved private text selections then include `highlights: [{id, quote, prefix, suffix}]`. Public note responses omit these anchors.
- Delete: `DELETE /api/notes/{id}`.
- Comments: `POST /api/notes/{id}/comments`.

Tags:

- `GET /api/tags` returns `{ "colors": { "<tag>": "<palette-key>" } }`.
- `GET /api/tags/{tag}` returns the normalized tag, its color key and its description.
- `PUT /api/tags/{tag}` accepts `{"color":"rose"}`, `{"description":"..."}` or both. Omitted fields stay unchanged; an empty description clears it. Descriptions allow at most 500 characters. Invalid colors, descriptions or empty updates return 400.

Other area follows the same pattern: read the route file for the method, body
and validation rules. Read the record before editing it. Change only what the
user asked. Report the record ID and what changed. Do not delete a record
without an explicit request from the user.

## Feature and contract discovery

The API surface covers notes, principles, tasks, comments, tags, books,
bookmarks, time tracking, holdings, trading, stocks, Nostr, configuration,
security and journal operations. Before using any API operation outside the
read-only chat tools:

1. Read the current route and its request/response contract in the Fermentario source or API documentation.
2. Use only the application's API. Never access the database or internal server modules directly.
3. Treat every `GET` as read-only only after checking that route's behavior.
4. Call `POST`, `PUT`, `PATCH` or `DELETE` only when the user asks for that change. The chat grants write access; use it only for the requested work.
5. Do not expose credentials, password data, private keys, or secret configuration.
6. Handle missing, unavailable, and partial data explicitly. Do not invent records or identifiers.

## Answer style

Answer the user's question directly. Separate observed facts from interpretation. Keep summaries grounded in the returned records and include links or identifiers when available.
