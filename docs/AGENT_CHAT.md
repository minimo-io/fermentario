# Local agent chat contract

The agent chat uses the server's installed OpenCode or Codex CLI. The agent has
terminal-level access, the same as OpenCode in a terminal: it can read and edit
files, run shell commands, and change journal data through the Fermentario HTTP
API. Each answer also gets temporary MCP tools that query current journal data
through allowlisted HTTP API `GET` routes. Those tools are read-only; writes go
through the normal API with `curl`. The browser stores the visible transcript in
local storage, keyed by the active journal id. The selected CLI stores its own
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

- `GET /api/agents` returns installed, supported harnesses, the selected
  harness, its saved model override, and its skill status. `GET /api/agents?models=1`
  also returns the selected harness's available model catalog. The catalog is
  read from that CLI and cached for one minute; other harness entries have an
  empty `models` array. Today the supported harnesses are OpenCode and Codex.
- `PUT /api/agents` accepts `{ "provider": "opencode" | "codex" | null }` to
  select or clear the active harness. It also accepts
  `{ "provider": "opencode" | "codex", "model": "<model-id>" }` to select a
  model, or an empty model string to use the harness default. The server checks
  that the harness and model are installed before saving the selection. Model
  overrides are saved separately for each harness. An unknown harness returns
  `400`; an uninstalled harness or unavailable model returns `409`.
- `POST /api/agents` uses the saved harness and model. It does not accept a
  model override in the chat body. The selected model is passed to both new and
  resumed CLI sessions.
- The skill version is the plain SemVer string in
  `.agents/skills/fermentario-api/VERSION`.
- Skill status is `missing`, `current`, `update-available`, `modified` or
  `unknown`. A sidecar checksum records the last skill copy Fermentario
  installed. The update route refuses a locally modified or unmanaged copy.

## Chat request and event stream

`POST /api/agents` accepts a JSON object with:

- `message`: required question (maximum 2,000 characters).
- `history`: recent turns used only when starting a new CLI session. The browser
  compacts it first (8 turns, 1,200 characters each, 8,000 characters total). A
  resumed session already holds the conversation, so the server ignores this
  history in that case. The browser sends it as a recovery seed for older
  OpenCode sessions that still refer to the removed `fermentario` agent.
- `historyOmitted`: number of older UI turns not included in that seed history.
- `sessionId`: optional provider-specific ID for a saved CLI session.

For each response, the route creates a short-lived capability bound to the
active journal and request origin. The origin is the local HTTP listener
(`http://<host>`): `adapter-node` reports `https` by default even when it
serves plain HTTP. The local `scripts/fermentario-agent-mcp.mjs`
server exposes `catalog` and `api_get`. `api_get` accepts an API path and
allowlisted query parameters, then makes a fresh HTTP GET request through
`POST /api/agents/read`. The capability expires after two minutes or 100 calls,
and becomes invalid when the answer ends or is cancelled.

The route rejects request bodies over 250 KB. API reads return at most 2 MB per
call. Use cursor pagination for full collections. The allowlist excludes
mutating routes, credentials, security settings, file/binary routes, and
external quote refreshes. The agent prompt requires fresh API calls for journal
questions, gives the app API base URL, and allows journal writes and code
changes.

Both CLIs run in the project directory with the user's normal configuration.
OpenCode adds the two Fermentario tools to the configured MCP servers and runs
with `--auto`; Codex runs with the `workspace-write` sandbox and network access.
The agent may edit code, run commands and call the journal API. The user stops an
answer with the stop button. There is a 20-minute hard limit per answer. A
single CLI output line may reach 8 MB; larger lines stop the run.
If a resumed OpenCode session reports `Agent not found: fermentario`, the browser
starts a new CLI session with the recent transcript. The old server session
remains stored; the visible browser conversation is preserved.

Chat responses use Server-Sent Events (SSE), one JSON object per `data:` line:

- `progress`: safe user-facing progress text.
- `session`: the resumable CLI session id; the browser saves it by provider.
- `delta`: user-facing answer text. Current CLI JSON formats may send the
  complete answer in one event rather than token-by-token.
- `done`: the answer finished.
- `error`: the agent failed after the stream started. Provider errors that the
  CLI reports on stdout are forwarded here with their real message.

Every prompt ends with a concise-answer instruction: shortest complete answer,
no preamble, no restating the question. The browser renders each answer as
Markdown (paragraphs, lists, tables, code blocks and links); raw HTML stays
disabled and links use the strict protocol allowlist. User messages stay plain
text.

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
