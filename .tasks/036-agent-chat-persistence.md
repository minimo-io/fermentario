Status: [DONE]

# Persist and improve the Fermentario agent chat

## Context

The agent chat currently loses its transcript when it closes. It loads large
API snapshots and rejects a question when the snapshot exceeds 40 KB. Agent
responses are returned only after the process finishes. The skill installer
copies the skill once and refuses to update an existing copy.

## Requirements

- Keep journal records read-only. Persist chat history in the browser, scoped
  to the active journal, unless the user asks for cross-device storage.
- Bound and compact API context and older conversation turns; do not reject
  ordinary questions because the journal has many notes or tasks.
- Show useful progress and stream the answer where supported. Do not expose
  private chain-of-thought.
- Version the Fermentario API skill and show its installation/update status in
  Settings → Agents.
- Never overwrite a skill copy that has user edits.

## Acceptance criteria

- Closing and reopening the chat restores the previous conversation.
- Large journals do not cause the current “snapshot too large” failure for
  standard prompts.
- Long conversations retain useful context through compaction.
- The user sees progress while the agent works and receives streamed answer
  text where the selected CLI supports it.
- Settings distinguishes missing, current, update-available and modified skill
  copies. An explicit update only replaces a managed, unmodified copy.
- `pnpm run check`, build, migration-safe smoke verification, and focused
  deterministic tests pass where applicable.

## Progress

- 2026-12-07: Started. Confirmed that the current chat sends up to 100 notes,
  all principles and all pending tasks, then rejects context over 40 KB. It
  keeps only eight prior turns and returns one complete response. Found an
  active process on port 4173; do not edit or run a journal migration while it
  has the journal open.
- 2026-12-07: Added question-relevant, bounded context compaction; browser
  transcript persistence per active journal; resumable OpenCode/Codex sessions;
  SSE progress and user-facing answer events; and versioned skill install/update
  guarded by a file checksum. Added deterministic tests. Next: run the full
  server/API verification gates and inspect the live status endpoint without
  making a model-backed agent call.
- 2026-12-07: Continuing from the checkpoint. Type checks and six focused tests
  pass; the production build exists. The smoke test reports a homepage
  difference, so inspect the exact diff and keep the existing baseline intact.
  Then verify the running server response, review the final changes, and finish
  task and lesson records.
- 2026-12-07: Completed the stream parser, including Codex answer-delta
  handling without duplicate completion text, and corrected task omission
  counts. The browser transcript and provider sessions stay journal-scoped and
  read-only. Final gates passed: `pnpm run check`, build with `build/index.js`,
  seven focused tests, `pnpm test` (249/249), and `GET /` (200). The smoke check
  records only the stable Ripio-attempt guarantee, not a live quote result. No
  real agent call or journal migration was run.
