# Local agent chat contract

The agent chat uses the server's installed OpenCode or Codex CLI. Each answer
gets temporary MCP tools that query current journal data through allowlisted
HTTP API `GET` routes. The tools do not preload a bounded journal snapshot and
cannot write journal data. The browser stores the visible transcript in local
storage, keyed by the active journal id. The selected CLI stores its own
resumable session on the server. Browser transcript storage does not sync to
another browser or device.

Closing the chat modal minimizes it. The modal stays mounted, so a running
answer keeps streaming and its result lands in the saved transcript. The
mini-app button shows the running dot while the answer is active, and the mini
apps list shows the `Running` badge. Reopening returns to the same
conversation. The send button becomes a stop button while the agent answers;
stop cancels the request and keeps the partial transcript. A full page reload
aborts a pending request, but the saved transcript survives.

## Agent status and selection

- `GET /api/agents` returns detected CLIs, the selected provider, and the
  selected provider's skill status.
- `PUT /api/agents` accepts `{ "provider": "opencode" | "codex" | null }`.
- The skill version is the plain SemVer string in
  `.agents/skills/fermentario-api/VERSION`.
- Skill status is `missing`, `current`, `update-available`, `modified` or
  `unknown`. A sidecar checksum records the last skill copy Fermentario
  installed. The update route refuses a locally modified or unmanaged copy.

## Chat request and event stream

`POST /api/agents` accepts a JSON object with:

- `message`: required question (maximum 2,000 characters).
- `history`: recent turns used only when starting a new CLI session.
- `historyOmitted`: number of older UI turns not included in that seed history.
- `sessionId`: optional provider-specific ID for a saved CLI session.

For each response, the route creates a short-lived capability bound to the
active journal and request origin. The local `scripts/fermentario-agent-mcp.mjs`
server exposes `catalog` and `api_get`. `api_get` accepts an API path and
allowlisted query parameters, then makes a fresh HTTP GET request through
`POST /api/agents/read`. The capability expires after two minutes or 100 calls,
and becomes invalid when the answer ends or is cancelled.

The route rejects request bodies over 250 KB. API reads return at most 2 MB per
call. Use cursor pagination for full collections. The allowlist excludes
mutating routes, credentials, security settings, file/binary routes, and
external quote refreshes. The agent prompt requires fresh API calls for journal
questions and forbids shell, file, and unrelated-service access.

For each answer, OpenCode disables other configured MCP servers and allows only
the two Fermentario tools. Codex disables other configured MCP servers and its
shell, app, browser, image, plugin, and multi-agent features. Both API tools
declare themselves read-only.

Chat responses use Server-Sent Events (SSE), one JSON object per `data:` line:

- `progress`: safe user-facing progress text.
- `session`: the resumable CLI session id; the browser saves it by provider.
- `delta`: user-facing answer text. Current CLI JSON formats may send the
  complete answer in one event rather than token-by-token.
- `done`: the answer finished.
- `error`: the agent failed after the stream started.

Pre-stream errors use JSON: `400` for invalid input, `409` for missing agent
selection, `413` for an oversized request, and `429` when another answer is
already running. Never emit reasoning or other private model-internal content.

`POST /api/agents` also accepts `{ "action": "install-skill" | "update-skill",
"provider": "opencode" | "codex" }`. These actions return JSON and do not
start a chat session. Installation only creates a missing file. Update only
replaces a skill file whose current checksum matches the managed installation.

`POST /api/agents` also accepts
`{ "action": "delete-session", "provider": "opencode" | "codex", "sessionId": "..." }`.
It deletes that provider's saved CLI session and returns JSON. The session id
must match the provider's format. The route rejects the request while another
answer is running (`429`) or when the provider's CLI is not installed (`409`).
The chat's **New conversation** button asks for confirmation, aborts a running
answer, discards the browser transcript, and then requests this deletion. If
the deletion fails, the reset stays and the chat shows a warning.
