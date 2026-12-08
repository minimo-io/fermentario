Status: [DONE]

# Give the Fermentario agent live read-only API tools

## Context

The agent chat currently fetches a bounded set of journal records in the
browser, sends it as a one-time context object, and tells the model not to use
tools. The shipped Fermentario API skill repeats that limitation. The user
expects the agent to query current API data while answering.

## Requirements

- Give OpenCode and Codex on-demand access to current, read-only Fermentario
  data APIs, including pagination.
- Do not grant journal write operations or access to credentials, security
  settings, SQLite files, or unrelated files.
- Require fresh API queries for journal questions; do not describe API results
  as a snapshot or rely on stale session data.
- Update the shipped Fermentario API skill and bump its version. Preserve
  installed skill copies with local edits.
- Do not make a model-backed agent call without authorization.

## Acceptance criteria

- Both supported CLIs receive a read-only Fermentario API tool during each
  answer.
- The tool queries live API routes and rejects non-allowlisted paths/queries.
- The chat no longer passes a compacted one-time journal context.
- The skill and API chat contract describe live, on-demand API access.
- Deterministic tests and required API/server verification gates pass.

## Progress

- 2026-12-07: Started after user correction. Confirmed the server prompt and
  shipped skill explicitly disabled tools and described bounded data as a
  snapshot. Added a shared safe-route catalog, a short-lived journal-bound API
  capability, and a local MCP server. The agent now receives the bundled skill
  contents on every turn.
- 2026-12-08: Added request/response bounds and capability tests; verified the
  MCP protocol and both CLI configuration paths without a model call. Each
  answer now disables other configured MCP servers; OpenCode denies every
  other agent tool, and Codex disables shell and unrelated app/browser/plugin
  features. The API tools advertise read-only behavior. All four required gates
  passed: check reported 0 errors and warnings, the build entry exists, the web
  smoke test matched 249 checks, and `GET /` returned 200. No model-backed
  agent call or journal migration was run.
