# Lessons Learned

## Offline PWA must work under `vite dev`
- This app only runs on the dev server, where `$service-worker` `build` is empty
  and the page loads modules from `/node_modules/.vite/deps`, `/src` and `/@vite`.
  A worker that skips those paths (or caches only `build` files) shows the
  boot loader forever when the server stops: the cached HTML loads, no module does.
- Dev uses network-first for every same-origin GET and keeps the last good copy;
  navigations fall back to the cached page. Cache only `200`, non-redirected answers.
- A silent server (Tailscale down) never refuses the connection, so add a short
  fetch timeout and remember the server is down for ~10 s; otherwise each module waits
  its own timeout. Never let `respondWith` resolve to `undefined`: use `Response.error()`.
- The worker only caches what the browser loaded online with the new worker active.
  After changing it, load each route once online (twice for the first install).
- Service workers need a secure context: `https://` or `localhost`. Plain
  `http://<tailscale-ip>:4173` never registers one.

## Service worker must bypass Vite dev assets
- Superseded by the entry above: bypassing dev paths removed offline support.
- Skip `/node_modules/`, `/@`, `/src/`, and `/.svelte-kit/` in
  `src/service-worker.ts` and skip `PAGE_CACHE` when `build.length === 0`.
  Otherwise stale HTML caches old `?v=...` Vite optimize hashes that return
  `504 Outdated Optimize Dep`, which Firefox surfaces as `NS_ERROR_CORRUPTED_CONTENT`.
- Always fall back to `Response.error()` instead of `undefined` inside
  `event.respondWith`.

## Note audio attachments and scroll-docked player
- Keep the single `<audio>` node mounted inside one element when switching
  between inline and fixed positioning; remounting through `{#if}` breaks
  active playback on scroll.
- Listen for `scroll` with `{ capture: true, passive: true }` on `window` so
  both document scrolling and fullscreen `<main>` scrolling update the dock,
  and reserve the player's height on its anchor wrapper to avoid layout jumps.
- Serve note audio with HTTP `Range` (`206 Partial Content`) and
  `Accept-Ranges: bytes` so browsers can seek inside SQLite-backed blobs.

## Heatmap color intensity uses opacity
- Scale active note-day opacity up with its count. Use the neutral cell as the
  base so low counts stay light in both themes.

## Agent chat settings stay out of the conversation header
- Keep the harness and model selectors available from a settings button in the
  Ask header. Use the shared slide and chevron motion for the disclosure.

## Restore smoke tests use the restored journal
- Restore replaces the active journal. Check post-restore records against the
  fixture or backup, not notes created in the journal before restore.
- Give every smoke result a unique name. Duplicate names collapse in the saved
  JSON object and then make the ordered check-set comparison fail.

## Agent chat stays on the API and read-only
- The chat must fetch journal context through the existing HTTP routes. Do not
  give a code agent a database path or run it from the project directory.
- Detect agent CLIs on the server process, not in the browser. Show the active
  choice in admin settings and fail clearly if the executable is no longer available.
- Install a shipped skill only when its target file does not exist. Never
  silently overwrite user-managed agent instructions.
- When `execFile` wraps a CLI failure, its rejected error also carries
  `stderr` and timeout fields; type those explicitly instead of assuming
  `ErrnoException` includes them.
- Journal-aware mini apps must not appear in the public home page or public
  mini-app picker. Keep them marked admin-only in the shared app registry so
  global search and every picker use the same rule.
- Settings tabs can contain more content than a phone viewport. Constrain the
  dialog to `100dvh`, keep its heading and tabs fixed, and scroll the active
  panel inside it; `min-w-0` on the grid item prevents long values from
  widening the dialog.
- Agent context must be selected for the question and compacted before it
  reaches the CLI. A fixed-size error turns an ordinary large journal into a
  broken chat. Keep the visible transcript in browser storage and resume the
  provider's native session for long-context compaction; show progress and
  user-facing answer text, never private reasoning.
- Omission counts should represent records absent before compaction. The
  compactor counts rows it removes, so callers must not count the same rows
  first or the prompt reports a doubled omission total.
- If an agent must query an API, do not preload a partial context and tell it
  not to use tools. Give it a narrow live API tool, enforce read-only access at
  the server boundary, and inject the shipped skill into each request so the
  model actually receives the guidance the UI says it uses.
- A per-answer MCP allowlist is not enough if a CLI also loads global servers or
  built-in tools. Inspect each CLI's effective config, disable unrelated
  servers and capabilities for that invocation, and fail closed if isolation
  cannot be confirmed.
- Keep settings content in the modal's native scroll area. A measured fixed
  height around panels can clip content when the panel changes after an async
  load; let the selected panel keep its natural height instead.
- Skill updates need both an explicit version and an installed-file checksum.
  Offer updates only for copies whose current bytes still match the last
  Fermentario-managed install; preserve untracked or locally edited files.
- Codex JSONL can stream `item.delta` events and then repeat the full assistant
  message in `item.completed`. Track item IDs and types from `item.started`,
  emit only user-facing deltas, and suppress the duplicate completion text.
- A smoke test for a live quote endpoint should assert stable evidence such as
  the ticker/source attempt, not volatile success, price or timeout fields.
  This keeps the upstream behavior visible without recording external drift in
  the golden file.

## Full-screen principle creation
- A dialog can have `role="dialog"` and still be a compact modal. Match the
  actual writing surface: full viewport, a growing text area, and top-level
  actions, as in New note.
- Give settings tabs enough modal width to show their labels and controls without
  forcing the user to scroll the tab row.
- A global expand/collapse action should use the existing disclosure buttons,
  not write storage keys directly; the buttons own both live state and persistence.

## Keeping the note editor open after save
- When saving no longer navigates, the route data is stale. Keep a local
  `currentNote`, pass it to `NoteEditorPage`, and update it with the saved note.
  Reset the pending cover to `undefined` after save, or the editor still thinks
  it has unsaved changes and Save stays enabled.
- The close prompt is an actionable toast with a 5 s timer. Keep the timeout
  as "keep editing"; only the explicit action navigates. Pause the timer while
  the toast has focus, or keyboard users cannot reach the action.

## Row titles and status pills
- A non-wrapping flex row lets a long title and two pills shrink into each
  other: the title wraps and the pill text breaks. Keep the title on one line,
  give each pill `shrink-0 whitespace-nowrap`, and put the pills in their own
  wrapping group. Apply the same pattern to every copy of the row.

## Library action choice
- Keep the last selected Library action in device storage and use it as the
  visible bottom-bar action. The other action stays available through the
  standard expandable bar; unavailable storage must not block either action.

## Release: v0.30.0
- Run the four release gates in order against the current build. The web
  smoke test uses the production build, not the development server.

## Bookmark metadata can finish after saving
- Saving during the metadata debounce or request must not discard the lookup.
  Store the bookmark first, then fetch missing fields and apply them only if the
  bookmark still exists with the same URL. Never replace nonempty user text.
- Retry incomplete bookmark metadata when the Library opens, and expose a
  retry action after failure. Pages can omit fields or block requests, so do
  not treat a saved URL as proof that metadata was retrieved.

## Library controls follow shared patterns
- List comment-count pills open the add-comment dialog; a separate chevron
  reveals existing comments. Do not use the count pill as an expand toggle.
- Reuse `CollapsibleSection` for pending and read bookmark groups, and keep
  bookmark cards compact. Check `docs/DESIGN.md` before adding controls.

## Library bookmarks and outside pages
- A bookmark belongs in the journal backup and restore path as well as the
  live database. Restore must clear bookmark children before parents and copy
  both tables when the backup contains them.
- URL metadata is optional. Restrict requests to public addresses, pin the
  resolved address for the connection, recheck redirects, and limit time and
  response size. A failed lookup must not prevent saving the URL.
- Node can request all addresses from a custom DNS lookup. A pinned single
  address needs `family: 4`; otherwise Node
  rejects the lookup result and every metadata request fails.

## Draft storage foundation
- Scope browser drafts to the journal and require a version match when writing
  or deleting a server draft. Never silently replace a competing draft.

## Note editor preview
- On mobile, open the preview in a modal rather than dividing the editor width.
  Escape closes the preview first, without discarding the draft.
- Keep preview visibility separate from the saved note. A desktop preference
  controls its initial state, and the editor can toggle it without saving.
- Render the draft with the shared note body so Markdown stays consistent.

## Note heading links
- Generate heading fragments from Markdown tokens, not rendered HTML. Give
  repeated headings distinct fragments and expand folded notes on arrival.
- A timeline can contain several notes with the same heading. Add heading IDs
  only on single-note pages to avoid duplicate document IDs.
- Build the contents index from the same parsed heading tokens and slug
  algorithm as rendered headings, so duplicate headings cannot point at the
  wrong target.
- Native fragment navigation can jump before a smooth-scroll handler runs.
  Prevent the index link's default action, update history without navigating,
  expand a folded note, then scroll to the heading. Keep reduced motion instant.

## Note highlights and Telegram reminders
- Persist a selected note highlight as its quote plus nearby text context, not a
  Markdown edit or a device-local range. Re-match context when rendering so
  small note edits do not make every highlight point at the wrong occurrence.
- Bind selection handlers to the rendered note node. A folded-state update can
  replace that node after mount, so mount-only listeners become detached.
  `selectionchange` fires on `document`, not `window`.
- A service worker cannot wake on a reliable schedule after the browser closes.
  Send Telegram reminders from the production server, and persist the local day
  already checked so restarts do not send duplicates.
- Never return bot tokens from settings APIs. Test the Telegram send path against
  a local stand-in for both success and provider errors; do not send test
  messages to a real chat in automated tests.
- Name settings tabs for the category, not its first implementation. Keep
  provider-specific labels inside the category so later notification channels
  do not require another top-level tab.
- Use a timezone dropdown populated from the browser's supported IANA zones
  instead of asking users to type an identifier; retain a saved zone and include
  `America/Montevideo` even if an older browser does not expose the full list.
- Theme commands must update both the root class and the saved `fermentario.config`
  value. Notify the admin layout too, so an already-open Settings panel does not
  show a stale theme selection.
- Keep the Mantra note reference in journal-backed admin configuration, not
  browser storage, so it follows the slogan across devices and backup restores.
- Link the Mantra button to `/admin/notes/<id>` instead of loading the note in
  a bespoke overlay. One note page already owns comments, folding, contents and
  the back link; a second viewer drifts and adds a dialog to close.
- Keep the slogan text and optional Mantra note in one admin form, with one
  save action after both fields. Do not split fields from their save control.
- Do not run a local dev server under a finite shell-tool timeout. Detach it
  with `nohup`, redirect its streams, and leave it available until the user asks
  to stop it; verify it is listening after a restart.

## Markdown spacing
- Do not apply `white-space: pre-wrap` to rendered Markdown containers.
  Parser-generated newlines between HTML blocks and list items become visible
  empty lines. Preserve paragraph line breaks on paragraphs instead.

## Note actions menu
- Keep the Note actions heading concise. The menu already acts on the selected
  note, so repeating its excerpt under the title adds clutter without helping
  identify the available actions.

## Release gate order
- Run `check`, then `build`, confirm `build/index.js`, then run the web smoke
  test against that build. The smoke test also checks the homepage response;
  do not start another server against the user's active data just to repeat it.

## Collapsible section actions
- Put actions that belong to a collapsible card inside its content, not in the
  header `actions` snippet. Header actions remain visible when the section is
  collapsed; content actions hide with the card.

## Urgent task visibility
- Keep the urgent flag on the task record and derive the global reminder from
  open urgent tasks. Marking a task done must remove it from both the admin
  reminder and Mini apps list without deleting the saved urgency.
- Link each reminder item to its task detail route so the alert is an action,
  not only a status message.
- Refresh the shared urgent-task state after every task completion path, not
  only from the task list. The same task can be completed from its detail page
  or a tag page.

## Remember note index state
- Store a note's contents-index state under a note-specific localStorage key.
  Load it on mount so server rendering keeps a stable default, and keep the
  control usable if browser storage is unavailable.
- A nested index needs its own toggle beside each heading link. Keep link
  navigation separate from the disclosure button so collapsing a branch does
  not block jumping to that heading.
- Persist collapsed heading IDs per note, not per component instance. Save only
  collapsed IDs so new headings default to expanded, and ignore invalid stored
  data.

## Slogan card controls
- Group secondary actions side by side as an absolute overlay inside the slogan
  card. Do not float them, reserve space, or change the slogan text layout.
  Make the full-screen view fill the dynamic viewport, center its content in a
  readable column, and keep the large serif type restrained. Use a visible
  close control and Escape to close the full-screen view.

## Shared header help
- Reuse the shared `help` store from both public and admin headers. The root
  layout owns the single Help modal, so the admin header should open that
  modal instead of mounting another copy.

## Heatmaps page shell
- When a page owns its Back link and title, classify its exact route as a bare
  page in the admin layout so the global header and section navigation do not
  appear above it.

## Folded note one-line cap
- Size the collapsed note cap from the first rendered block's line height, not
  the body's base line height. A leading heading has a larger font and top
  margin, so a base-line cap hides it completely. Remove the first block's top
  margin in the note body.

## Screen lock and global key listeners
- Svelte delegates a component's `onkeydown` to the document, so
  `stopPropagation` inside a Svelte handler cannot stop a `window` listener
  that another component owns. A full-screen lock needs native listeners: a
  capture listener for keys outside its panel, and a listener on the panel so
  keys typed into its input never reach the window. Without the second one, `:`
  opened search behind the lock.
- Never hide the app behind a password the journal does not have. Check the
  status before locking, and release a stored lock when the password was
  removed: otherwise one backup restore or a cleared hash bricks the page.

## Slogan linked entries
- Keep the slogan prose together, then render all `[[id]]` references together
  on one separate line. Do not insert a line break for each reference.

## Slogan horizontal rules
- The slogan formatter escapes input before restoring its safe HTML allowlist.
  Add supported tags to that allowlist and render block tags in a block
  container, not a paragraph.

## Note comments in the timeline
- Page notes and comments with one chronological cursor. Fetching comments only
  for visible notes would hide today's comment on a note from last year.
- Use the saved comment ID for navigation. A pin or edit can change a row's
  position without changing the destination.

## Session: Route every To-Do list
- The browser Back button restores only what is in the URL. A list selected by
  component state (`activeGroup`, `progressView`) is invisible to history, so
  Back from a task landed on the default view. Put the list in the route.
- Moving the task page to `/admin/todo/task/[id]` is what frees
  `/admin/todo/[slug]` for groups. A `[slug]` load also catches the old
  `/admin/todo/<task-id>` links and 307s them to the new task route.
- `/admin/todo` needs a server load, not a universal one: only a server load
  can read the `todo-list` cookie and redirect before the shell renders.
- Group slugs must be stored, not derived from the current name, or a rename
  breaks every saved link. Backfill them in a migration and treat `progress`
  and `task` as reserved.
- Restore copies rows with an explicit column list. Every new column must be
  added there too; for slugs, copy a per-row placeholder (`legacy:<id>`), then
  backfill, because a constant `''` collides with the unique slug index.
- Running `pnpm run db:migrate:all` is part of the change, not a deploy step to
  hand back. This journal is local; apply the migration in the same task.

## Session: Render links in task text
- Render task text through one component (`TaskText.svelte`) so lists, the task
  page, tag pages and the Done list cannot drift.
- A clickable title that must contain links cannot be a `<button>`: nested
  anchors are invalid HTML and the browser drops the link. Use a `role="link"`
  region and ignore the row click when the event target is an anchor.
- Keep the shared `.note-markdown` link styles in `app.css`; task routes do not
  mount `NoteBody`, so its scoped style was not there to style the pills.

## Session: Collapse the admin slogan
- Reuse `CollapsibleSection` so the slogan follows the shared `slide` timing,
  chevron motion and localStorage persistence pattern.
- Keep it expanded by default; a saved collapsed preference applies only in
  that browser.

## Session: Show the latest note in the mini-app picker
- Determine “latest” by `updated_at`, not by creation order, so editing an old
  note makes it the direct-open target.
- Keep direct navigation separate from the main New note action. A failed
  latest-note lookup must not block note creation or the rest of the picker.
- Keep the sub-button label concise; do not add note content excerpts unless
  requested.

## Session: Move EPUB Library into mini apps
- Remove a moved feature from the section registry and section-order sanitizer,
  not only from the rendered tab list; otherwise stored navigation can retain
  an invalid section.
- Keep the previous route as a redirect when moving a section to a tool route,
  so saved links continue to work.
- In web-smoke tests, avoid using tiny numeric timestamps for fixture rows:
  the baseline normalizer may treat the same number in unrelated fields as
  runtime data.

## Session: Show a QR code for the dev server
- Build phone URLs from the current dev origin’s protocol and port, but get
  interface addresses on the server; the browser cannot reliably discover the
  computer’s LAN or Tailscale address.
- Keep interface discovery on the server and expose only private LAN IPv4 and
  Tailscale IPv4 addresses. Keep the phone QR command available in local
  production builds as well as dev builds; when the Tailscale CLI is missing,
  detect its CGNAT address only on a Tailscale or utun interface.

## Session: Open commands with a colon shortcut
- Let the shared search store carry the requested initial mode. This keeps
  opening the palette and choosing command mode in one state transition.
- Ignore global text shortcuts inside editable fields and dialogs so normal
  typing and modal controls keep their expected behavior.

## Session: Read a KeePass vault in the browser
- KDBX 4 commonly uses Argon2, which kdbxweb does not provide. Supply and
  test an Argon2 implementation; AES-only tests do not establish compatibility.
- Terminate the vault worker on lock and guard asynchronous unlock results so a
  cancelled unlock cannot put a database back into the unlocked state.
- The browser can delay background timers. Check elapsed wall time again when
  the page becomes visible, before allowing further vault activity.

## Session: Add note covers during creation
- Create the note and cover in one database transaction. A separate upload
  after creation can leave a saved note behind and create duplicates on retry.
- Keep image previews in memory rather than session storage, and tell the user
  that reloading clears the selected image while text and date still persist.
- Use one cover component for private rows, public rows and note pages so
  image viewing and uncropped detail views stay consistent.

## Session: Persist encrypted vault files per journal
- Put KDBX files next to the loaded journal database, not in browser storage or
  the SQLite journal. Derive the directory from the server's active journal
  handle; never accept a file path from the client.
- Keep only file names and metadata server-side beside the encrypted bytes.
  Never persist the master password or decrypted entry data.
- Lock an open worker if the loaded journal changes, including when the app has
  no journal during a switch.
- For offline support, cache only encrypted vault bytes and their journal ID
  in IndexedDB. Keep API responses out of the service-worker cache, and compare
  the server file timestamp with the cached file before claiming it is current.

## Session: Protect vault files from commits
- Ignore KeePass databases, key files and their backup suffixes throughout the
  repository. Ignore rules do not protect files that Git already tracks, so
  check tracked and staged paths separately before a commit.

## Session: Search command aliases and global dialogs
- Store global dialogs outside route-specific headers. Commands must open the
  same shared Help modal that the homepage button opens, including on admin
  routes where `PublicHeader` is not mounted.
- Keep command aliases in the command registry and display them in Help. The
  exact-code search and `:` command search must both resolve aliases.

## Session: Note link picker placement
- A textarea can fill a modal or viewport, so absolute positioning against its
  parent does not place a suggestion list near a useful edge and can clip it.
  Position the list against the textarea's viewport rectangle, flip to the
  side with more room, cap its height, and update it on scroll and resize.

## Session: Render Markdown links inside note tables
- Style parsed Markdown anchors explicitly because Tailwind's reset removes
  browser-default link colors and underlines, including inside rendered tables.
- Add `target="_blank"` and `rel="noopener noreferrer"` in the Markdown link
  renderer so inline, auto-linked and table links share safe new-tab behavior.

## Session: Give note editing its own route
- Use `/admin/notes/[id]/edit` for editing so refresh, direct links and browser
  history identify the editing state; keep `/admin/notes/[id]` as the read view.
- Apply the note's monospace preference to the editor textarea, not only the
  rendered note body.

## Session: Retire a journal-backed feature
- Never remove an applied migration from `MIGRATIONS`; keep its schema version
  in the sequence, then add a later migration to drop the retired table.
- Restore must ignore a table dropped by the current schema, even when an old
  backup still contains it. Clear retired browser-storage keys separately.

## Session: Remove AI features but keep note read-aloud
- Remove AI database methods from the shared journal layer as well as server
  routes. Leaving those methods behind keeps hidden references to retired
  tables in fresh schemas.
- Keep `/api/status` only if it still has a user; a model-status route is not a
  general health check. Use an existing journal API for diagnostics instead.
- Update smoke fixtures, onboarding schema expectations, and the golden output
  when a feature is removed. Test restore against a fresh journal schema.
- For startup probes, poll the journal-status endpoint and wait for a response;
  do not require a 2xx response because broken journals correctly return 503.

## Session: Native read-aloud support
- `src/lib/speech.ts` also provides speech-recognition exports used by the
  composer. Keep that API intact when adding browser speech synthesis; separate
  the shared read-aloud helpers rather than replacing the module.
- Speech synthesis can fail asynchronously or accept a request without
  starting. Report unsupported APIs, runtime errors and missing start events;
  expose system voices without assuming voice lists load immediately.

## Session: Per-note monospace display
- Keep the font preference on the note row, default it to false in the
  migration, and include it in restore so old backups reset to the normal font.
- Update the shared Note type, journal row mapper, API patch handler and
  journal method registry together; the method registry is what makes it
  available through the server database facade.
- Apply the class in the shared body and public excerpt. Keep the setting out
  of creation and editing; place it in the actions menus on list rows and
  single-note pages.

## Session: Clickable links in note print output
- Printable notes must use the shared `renderNoteContent` pipeline instead of
  `inlineMarkdown` alone. The shared pipeline also turns bare URLs into
  anchors and resolves `[[note-id]]` links with their live labels.
- Cover this with a print-route smoke assertion for a real `href`, not only
  the route status and content type.

## Session: Use one full-screen note editor
- A compact edit dialog in the note list and inline editing on the detail page
  feel unlike the full-screen creation editor, especially on phones. Route
  both edit entry points through one full-screen form and keep edit-only fields
  (title, video and cover) within its controls.
- Keep API persistence and cover upload in the route callbacks; the shared
  editor owns layout, date input, keyboard handling and local cover preview.
- On phones, autofocus can open the keyboard as soon as the editor appears.
  Collapse secondary fields by default so the text area keeps useful height;
  opening Details should dismiss the keyboard, and closing it can return focus
  to the text.

## Session: Render note text as Markdown
- A few regular-expression replacements do not scale to Markdown blocks.
  Render note bodies through one CommonMark/GFM parser and sanitizer on every
  display surface; leave editor values untouched.
- Parse `[[uuid]]` as an inline token before normal links. Replacing text in
  rendered HTML can incorrectly activate references inside inline or fenced
  code.
- Keep raw HTML disabled and test tables, headings, tasks, URL links, note and
  principle references, plus the code boundary in the printable route.
- A passing build and HTTP smoke test do not prove a long-running Vite dev
  server has refreshed its optimized dependency cache after new packages are
  installed. Open the affected route in a real browser, inspect failed
  requests and page errors, and restart Vite when it reports `Outdated
  Optimize Dep`; verify the route again after restart.
- Keep the note renderer safe with Markdown's raw-HTML-off mode and an explicit
  URL-scheme allowlist. Do not import a Node-only HTML sanitizer into the
  shared client/server renderer; it can externalize `fs` and `path` in Vite.

## Session: Keep detail pages free of the admin shell
- Note, task and principle detail routes already own their back controls.
  Render those routes without the global admin header, market rail, reminder
  or section tabs; keep their detail content and route-local navigation.
- Match only the exact single-item route depth so section pages such as
  `/admin/notes` and nested tools keep their normal shell behavior.

## Session: Global toast placement
- Keep global action-result toasts at the viewport bottom and above modal
  overlays. Include the device safe-area inset so they stay visible on phones.

## Session: Journal-backed admin reminder
- The reminder is private presentation data, so it cannot go into
  `public_config`: `/api/public/config` is anonymous. Schema 43 adds the
  single-row `admin_config` table; `/api/config/admin` is the write namespace.
- The value is server-loaded by `src/routes/admin/+layout.server.ts`, so the
  card is in the first HTML paint and does not pop in after a client fetch.
  The layout keeps it in state and updates it from the PATCH response.
- The smoke script hard-codes the schema version and asserts page chrome.
  Bump both together: the legacy-import check to 43, and a second
  `/admin/notes` fetch after setting the motto, which proves the server load
  reaches the shell.
- Restore replaces the journal, so it must clear `admin_config` even when the
  backup predates the table. Keeping the old message would leak state across
  journals.
- `sanitizeMotto` preserves newlines; the public config helper collapses
  whitespace for titles and descriptions and must not be reused here.
- The reminder reuses the note-link convention: `[[id]]` in the motto, the
  shared `NoteFinder` for picking, and `renderPlainLinks` for the pill. The
  resolved `links` array is derived on read, never stored, so a renamed note
  never leaves a stale label. `NoteFinder` grew a `placement` prop because
  its list opens upward for the composer and that clips at the top of a
  settings dialog.
- The smoke reminder carries a fixture note id, not the note it creates: the
  masker replaces whole volatile values, so a fresh UUID inside the motto
  string would land in the golden and fail the next run.

## Session: Composer save behavior + model refusal handling
- The "bar changes / input field disappears" bug was `saveNote()` calling
  `onMode('')`. The note input only renders inside `{#if mode === 'note'}`,
  so saving collapsed the composer to just buttons. Fix: removed `onMode('')`
  from `saveNote()` — mode must stay `'note'` after submit.
- The "text not cleared" bug was `bind:value={text}` on a plain (non-$bindable)
  prop, tangled with the unmount above. Fix: made the input controlled —
  `value={text} oninput={(e) => onText(e.currentTarget.value)}`.
- "I'm sorry, but I can't assist with that." on summary reload was a Qwen
  0.5B canned refusal, not a crash. Fixes: (1) `chat()` in models.ts detects
  refusal regex and retries once with sampling (`do_sample:true`,
  `temperature:0.9`, `repetition_penalty:1.1`) + injected user nudge;
  (2) summary endpoint has REFUSAL_FALLBACK per language (en/es/pt) so refusal
  text never reaches the UI.
- Casting a model callable `as never` makes it uncallable in TS; use
  `as unknown as (messages: unknown, opts: unknown) => Promise<unknown>`.
- `svelte:window` tags MUST be top-level in a Svelte component. Placing one inside
  `<main>`/`<div>` fails svelte-check: `svelte_meta_invalid_placement`.
- lucide-svelte 1.0.1 is a deprecated publish. The package root barrel import fails
  under Node/ESM. Use per-icon subpath imports instead: `import Settings from
  'lucide-svelte/icons/settings'` (resolves + typechecks + builds).
- CORRECTED: lucide-svelte is deprecated by Lucide itself ("Please use
  @lucide/svelte instead"). Install `@lucide/svelte` (v1.47.0, peer svelte ^5).
  Import icons per-icon: `import Settings from '@lucide/svelte/icons/settings'`.
  Its exports map serves .js wrappers (not raw .svelte), so Node SSR loads them
  fine. The old `lucide-svelte` package 500s on GET / with
  ERR_UNKNOWN_FILE_EXTENSION ".svelte".
- Svelte 5 `$state` initialized from a prop is flagged as
  `state_referenced_locally`. If the one-time seed is intentional (open-modal
  form), suppress with `// svelte-ignore state_referenced_locally` on the line.
  Wrapping in `(() => ...)()`, object literals, or helper functions does NOT
  silence it and can also change types.
- Do not auto-show the large weekly recap card. `dismissed` defaults to true and
  the "Weekly recap ▾" chip toggles it open. This also fixes the layout-shift
  flicker the user saw (notes appear/disappear on load).
- The Models button must not be gated behind `{#if week && dismissed}`; Models
  status is unrelated to the recap. Render it unconditionally.
- Note save/delete must use non-forced summary refresh (`force=false`);
  `?rf=1` is reserved for the explicit Re-brew button. Forcing on every note
  caused the "bar below changes" complaint (a full recompute + bar flash).
- Language config: `fermentario.config` in localStorage with `{ modelLang,
  entriesLang }` (en/es/pt). Model lang → `?lang=` on /api/summary GET →
  `LANG_DIRECTIVE[lang]` appended to the chat prompt. Entries lang → `r.lang`
  (SpeechRecognition) + Composer placeholder. TTS → `utterance.lang`.
- Anchor-based edits in Python: avoid literal whitespace in multi-line anchors;
  spaces vs tabs caused 5 misses in one batch. When an anchor fails, re-read the
  current file and re-apply with exact bytes rather than guessing.
- Gate: `pnpm run check` (svelte-check) must print `0 errors and 0 warnings`.
  `pnpm run build` is a separate bundle smoke check (types vs bundling).

## Session: Weekly recap grounding + note action menu
- The weekly recap was hallucinating (invented a product launch from 4 trivial
  notes). Root cause: it used `retrieve('this week journal', {topK:8})` — RAG
  vector similarity to an abstract query — plus a prompt that DEMANDED themes,
  moods, worries, wins and "their startup", which a tiny 0.5B instruct model
  fills with fabricated boilerplate. Fix: feed the recap the ACTUAL week's notes
  (`notesBetween` → `contextFor`, no retrieval) and rewrite the prompt to be
  strictly grounded ("Only reflect these notes; never invent events/numbers/
  people/products/meetings; if notes are short, say so plainly; do not mention
  the startup unless the notes do").
- A 0.5B instruct model still emits chatty meta ("Sure, here's a summary:…",
  "This summary captures the essence…", "Thanks for sharing!"). Defense in
  depth: (1) sampling instead of greedy decode for the recap (`sample: true` →
  `do_sample, temperature 0.9, repetition_penalty 1.1`) avoids the templated
  greedy path; (2) `clean()` strips model preamble up to a `:\n\n` boundary,
  keeps only the first paragraph block (drops trailing meta-commentary), and
  strips wrapping quotes; (3) maxNewTokens cut 220 → 140 to force brevity.
- The 0.5B model's grounding is near its ceiling; prompt-only fixes remove
  gross fabrication but not all color. The real cure is a larger instruct model
  (e.g. Qwen2.5-1.5B-Instruct) — offered to the user, who chose prompt-only for now.
- Dev port: vite.config.ts now pins `server: { port: 4173, strictPort: true }`.
  strictPort makes Vite fail loudly instead of silently hopping (5173→5174→5175).
- Per-note controls: the ▶/× text glyphs were unusable on mobile. Replaced with
  a single `ellipsis-vertical` icon button opening `NoteActionsMenu.svelte`
  (bottom-sheet on mobile via `place-items-end sm:place-items-center`, big
  `min-h-11` targets: Read aloud / Copy with feedback / Delete). Delete then
  opens the reusable `ConfirmDialog.svelte` (`title, message, confirmLabel,
  cancelLabel, confirmTone, onConfirm, onCancel`) — built as a generic component
  for use by any future destructive action in the project.
  - Reusable dialog pattern: fixed inset z-50 backdrop, `role="dialog"`,
    `aria-modal="true"`, `tabindex="-1"`, backdrop-click + Escape close,
    destructive confirm tinted rose, label defaults Delete/Cancel.

## Session: honest summaries + selectable chat model
- 0.5B still fabricates even with a minimal prompt (measured: fabricated recap
  scored 0.615 cosine vs the best-matching real note — a similarity guard
  would NOT reliably catch it). Prompt-only fixes remove gross fiction but not
  invented color; the 0.5B model cannot faithfully paraphrase.
- Final approach (shipped): TWO mechanisms, no reliance on the model's
  honesty. (1) A deterministic sparse-week gate in api/summary: if the week's
  combined note text is under 40 words, skip the LLM entirely and emit an
  honest recap quoting each entry verbatim ("The notes this week were just a
  few short entries: "...", "...". There was no other content."). Fabrication
  is structurally impossible for sparse weeks. (2) For substantial weeks the
  LLM runs with the minimal prompt (system: "You write short summaries of
  private journal notes."; user: "Write one paragraph summarizing the following
  notes. Do not make things up, just a short summary of what's in the notes:")
  — the earlier verbosity constraints and 3-5 sentence minimum were REMOVED;
  a minimum length is a trap that forces padding on sparse content.
- Model is now selectable. Shared list lives in client-safe src/lib/chat-models.ts
  ({id,label,detail} options; ids '0.5b'|'1.5b'). Server maps id→repo in
  models.ts (CHAT_REPO), `setActiveChatModel(id)` resets chatPromise +
  modelProgress.chat so a switch reloads. `getActiveChatModelId()` exposed on
  /api/status. The summary GET takes ?model=<id> and applies it (this also
  selects the model the composer /api/chat uses, since it's process-global
  server state). UI: the model selector lives in the Models &amp; status modal
  (ModelsModal.svelte), replacing the static "Summary model" row, next to the
  Re-brew recap button. It is NOT in the Weekly card — the user was explicit the
  model config belongs in the Models modal only. +page passes model/models/
  onModelChange into ModelsModal; choice persists in fermentario.config as chatModel.
- saveConfig must MERGE partials (`config = { ...config, ...p }`), not replace —
  ConfigModal sends only langs and would otherwise wipe the chatModel choice.
- id→repo mapping lives once in src/lib/chat-models.ts (ChatModelOption.repo);
   models.ts derives CHAT_REPO from it, and ModelsModal shows the repo of the
   selected model. Keep optional-vs-required prop lists in sync between +page
   and components (svelte-check enforces it, 0 warnings).

## Session: model readiness gating + cursors (no more "hangs")
- First honest check: model folders in the cache are NOT proof the weights are
  there. Qwen2.5-1.5B-Instruct had config/tokenizer + only partial
  `model_int8.onnx.tmp.*` files — a download that never finished. Always verify
  the actual weight file `onnx/model_int8.onnx` exists before claiming a model
  is downloaded. `chatDownloaded` now checks exactly that file, not the folder.
- `warmChatModel()` must swallow its promise rejection. loadChat() rethrows
  after setting phase=error; a fire-and-forget warm call left the rejection
  unhandled → Node 24 crashed the whole dev server (ELIFECYCLE) on a missing
  weight file. Use `void ensureChatLoad().catch(() => {})`.
- NEVER gate `allowRemoteModels=false` on folder existence: a partial cache
  throws `ModelFileNotFoundError` and kills the process. Only force local-only
  when the exact weight file is present; otherwise leave remotes on so the
  model can genuinely download.
- Do not auto-warm on every /api/status poll. Loading a missing model started a
  background download on each 4s poll and re-created partial .tmp files.
  /api/status now warms ONLY when `chatDownloaded(id)` is true (disk load, no
  network). Unowned downloads start only on an explicit dropdown switch or the
  Re-brew button.
- Truthful status contract: GET /api/status exposes `chatModel`,
  `chatReady` (loaded id === selected id && pipeline built), `chatDownloaded`
  (weight file present), plus progress.chat {phase,pct,message}. The summary
  route still takes ?model= and re-fetch adds &model=config.chatModel.
- ModelsModal Re-brew button states (gated on chatReady, matching the user's
  complaint "I can re-brew before the new model has finished"): Brewing…
  (summary running) / Re-brew recap ↻ (enabled only when chatReady) /
  Loading model… or Downloading model… {pct}% (disabled) / Download model &
  re-brew (enabled only when weights are missing AND not started — the honest
  way to begin a real download).
- Loading a model into onnxruntime-node blocks the main thread during session
  creation; a large/streaming 1.5B load can stall status polls for a while.
  Keep the selected default (0.5B) cached so the normal path never downloads.
- Tailwind v4 REMOVED the CSS preflight rule that set `cursor: pointer` on
  buttons. Add a global recovery in src/app.css `@layer base`:
  `button:not(:disabled), select:not(:disabled), [role='button']:not(:disabled)
  { cursor: pointer; }` and `button:disabled { cursor: not-allowed; }`.
  The Settings backdrop keeps its deliberate `cursor-default`.
- Verify a dev server is actually alive after a crash (curl GET / → 200); a
  wedged/choken process returns 000 or empty bodies while still holding the port.
  Refuses: node process exits 1 with `[ELIFECYCLE] Command failed` when a model
  load rejects — check /tmp/ferm_dev*.log before reporting a hang.

## Session: Re-brew must always recompute + card spacing
- The Re-brew button "did nothing" once a recap existed because api/summary had
  TWO shortcuts: the stored recap (which respected `force`) AND a module-level
  in-memory memo (`cache` keyed on countNotes:latestTimestamp) that did NOT
  respect `force`. Every brew warms that memo, so clicking Re-brew returned the
  memoized text instantly and never ran the LLM. Fix: `if (!force && cache?.key
  === key)` — `rf=1` now always recomputes; non-forced refreshes (page load,
  note save/delete) still use memo/stored recap.
- Two cache layers with different force semantics is a footgun: when adding a
  short-circuit in route handlers, gate EVERY cached layer on the same flag.
- Spacing around the Weekly card: header was `mb-10`, card section had no
  margin. Adjacent positive vertical margins COLLAPSE to the larger value
  (CSS), so adding the card's own `mt-5` while keeping header `mb-10` would
  still render a 2.5rem gap. Fix: header `mb-10`→`mb-5`, card wrapper section
  `mt-5 mb-5` → symmetric 1.25rem above and below with the heading row and the
  timeline.
- After the memo fix, Re-brew on a sparse week finished in ~1ms (deterministic
  gate), so it *felt* like "does not process". User-facing fix (chosen over
  bypassing the sparse gate, which would re-enable LLM fabrication): enforce a
  minimum visible processing window in the client — measure the fetch round
  trip, pad to 900ms, and keep `summaryLoading` true until then — so an
  explicit Re-brew always shows the "Brewing…" state. Set `summaryLoading =
  false` in a `finally`, not after the await.
- Re-brew must also reveal the (dismissed) Weekly card when it finishes:
  `if (withLoading && d.exists) dismissed = false;` in refreshSummaryAnswer.
  Only the modal's Re-brew passes withLoading=true, so note save/delete and the
  initial load never pop the card open.

## Session: /api/chat is SSE, not JSON; FTS5 needs sanitized queries
- /api/chat returns a `text/event-stream`. The client handler still did
  `fetch(...).then((r) => r.json())` and read `d.answer` — streaming predated
  the handler, so every Ask threw and showed "Something went wrong asking the
  archive." Fix: `handleAsk` reads `res.body` with a TextDecoder, splits frames
  on `\n\n`, appends `{t}` token events to the answer, throws on `{error}`.
- Flip side of the same bug surface: raw user questions passed into
  `notes_fts MATCH ?` crash FTS5 — `?`, `"`, `*`, `:`, etc. are query syntax
  ("fts5: syntax error near "?""). The sanitizer lives INSIDE ftsCandidateIds
  (db.ts): split to word tokens of 3+ letters, double any embedded quotes, and
  join as `"t1" OR "t2"`. Empty safe terms → skip FTS, cosine-only retrieval.
  Never hand free-form user text to MATCH.
- Test Ask end-to-end with curl and parse the SSE frames (160 events, tokens,
  done) rather than expecting a single JSON body. A 0.5B model may still emit
  an inline "I'm sorry…" prefix before its actual answer — that is model
  behavior, not a transport bug.

## Session: mobile composer bar
- Mobile bottom bar was too crowded (Note + Ask + input + Speak + Save). Rework
  Composer.svelte responsive: below `sm` the mode switch is a compact segmented
  control (`Note | Ask`, active pill `bg-stone-900 text-white`), the input is
  ALWAYS visible (before, mode `''` rendered a bar with no input at all — the
  user had to tap Note first), speak collapses to a circular mic icon
  (`@lucide/svelte/icons/mic`), and the primary action (Save/Ask) stays.
  Desktop (`sm:`) keeps the previous layout. Note the `hidden sm:flex` /
  `sm:hidden` pair for the two switches.
- Mobile toggle no longer supports deselecting to `''` (mode `''` ≈ note in the
  render condition), so switching is direct: Note→'note', Ask→'ask'.

## Session: Ask input clear + grounded sources
- Ask input did not clear on submit even after `onQuestion('')` was called.
  Root cause: the input used `bind:value={question}` on a NON-$bindable prop —
  the local write works while typing but the parent push is racy. Replace with
  the same controlled pattern as the note input: `value={question}` +
  `oninput={(e) => onQuestion(e.currentTarget.value)}`, then prop writes
  (including `''`) always flow. Rule: NEVER `bind:` a plain prop in Svelte 5;
  use value+oninput+callback.
- "The Ask has no clue of the notes": retrieval actually works (the SSE
  `done` event returned all 4 real notes as sources). The 0.5B model just
  ignores the grounded context and fabricates a generic reply. Fix at the UX
  level, not the model level: /api/chat now includes `content` on each source
  note in the done event, and Composer renders a "Source notes" list under the
  answer with the actual excerpts. The user always sees which notes were used,
  even when the model rambles. (A larger model is the real cure mid-term.)

## Session: Notes/Ask top tabs + persisted ask history
- New `ask_history` table (id, question, answer, sources JSON, created_at),
  auto-created at db.ts module load. Helpers: insertAsk (returns uuid),
  listAsks (ASC by created_at), deleteAsk. New routes: GET /api/asks,
  DELETE /api/asks/[id].
- /api/chat persists each completed Q&A server-side BEFORE emitting the done
  event, and the done event carries `entryId` — the client appends the entry
  locally from that id (no reload flicker). Save is wrapped in try/catch so a
  DB failure never breaks the SSE stream.
- Top-level view is now `view: 'notes' | 'ask'` in +page, switched by pill
  tabs under the header (active pill bg-stone-900 text-white). Notes view
  renders Weekly + Timeline; Ask view renders the new AskTab thread. Save note
  -> view 'notes'; submit ask -> view 'ask' (user-requested auto-tab).
- Composer bottom bar: the Note/Ask switch is GONE — top pills are the single
  switcher (solves the earlier "too many bottom buttons"). Bar is now just
  input + mic + primary action per view. Mic fills whichever input the current
  view has (onText for notes, onQuestion for ask).
- AskTab: scrollable history (per-entry × DELETE), live streaming entry while
  answering (spinner), collapsible "Source notes" via native <details>,
  auto-scrolls to bottom in an $effect on the bound container. The old floating
  answer box is removed — the thread is the single source of truth for answers
  and closes via per-entry ×.

## Session: AI auto-tags (task 001)
- New `note_tags` table (note_id FK ON DELETE CASCADE, tag, PK (note_id, tag)).
  `Note.tags` lives in BOTH src/lib/server/db.ts and src/lib/types.ts — miss
  the client one and svelte-check fails with "Property 'tags' does not exist"
  on the derived grouped list in Timeline.
- Never query tags per note in a loop. `tagsByNote(rows)` builds one
  `WHERE note_id IN (?,?,…)` query for the whole page; `withTags(rows)` maps the
  result back. listNotes(500) would otherwise mean 500 round trips.
- Tagging is fire-and-forget everywhere: POST /api/notes does
  `void tagNote(...)` and returns 201 immediately; GET /api/notes awaits
  `ensureTags()`, the single-flight `ensureIndexed()` analogue. `ensureTags`
  gates on `getChatModelReady()` so it never forces a model load from a GET.
- THE 0.5B MODEL CANNOT TAG. Live probes returned: the user prompt echoed back
  verbatim, meta-plans ("To complete this task, I will follow these steps"),
  a "Red Herring" logical-fallacy answer, and a Python class definition. Same
  failure class as the Ask feature. Treat any structured output from 0.5B as
  untrusted and validate it before it reaches the database.
- Prompt wording made no difference: "Output ONLY…", "Tags for X are:", and
  "nothing else" all failed. Do not spend cycles tuning prompts for 0.5B.
- Lesson: an output filter must be stricter than "it is a string". The first
  `cleanTags` stored `tagged "cooked" before "pasta` because a 1-item,
  comma-less junk line passed the per-token checks. Now reject: quotes left in
  the token, >40 chars, >4 words, and require >=2 tags total. Refuse-on-parse
  is the correct default for model output.
- When the active dev server's stdout is not captured, `console.error` is
  invisible. Debug by appending to a /tmp file from the server module, and
  remember a stale /tmp/ferm_dev*.log can be attached to a dead process —
  check the log mtime against the running PID before trusting it.
- sqlite3 CLI has foreign_keys OFF by default, so a manual DELETE there can
  orphan child rows that better-sqlite3 would have cascaded. Delete test rows
  through the API so the real cleanup path runs.

## Session: Edit notes (task 002)
- NEVER test a write endpoint against the user's real data. PATCH was verified
  against their only real note and overwrote it. The full original was recovered
  from an uncheckpointed WAL page with `strings data/fermentario.db*` (also
  present in the ask_history source copy), then restored. Create a throwaway
  note for write tests and delete it through the API afterwards.
- A user note may also be recoverable from a sibling feature: `/api/chat` stores
  source note content verbatim in ask_history, so an accidental edit is usually
  recoverable even after the notes row is overwritten.
- SQLite FTS5 virtual tables have no UPDATE. Rewrite them as
  DELETE + INSERT (done in `updateNote`). Also, the system `sqlite3` CLI on this
  machine has no FTS5 module ("no such module: fts5"), so FTS checks must run
  through the app's own better-sqlite3 from `node -e`.
- `updated_at` must be forced past `created_at`
  (`Math.max(Date.now(), created_at + 1)`) because notes can be created with a
  backdated `created_at`, and a same-millisecond write would leave the note
  un-flagged as edited.
- Editing invalidates derived data: the vector and the tags describe the old
  text. Re-embed with `indexNote` and clear + retry `tagNote` in the background.
  Clearing the tags (instead of keeping stale ones) lets `ensureTags()` pick the
  note up on a later GET /api/notes.
- `let x = $state(prop.value)` in a Svelte 5 component triggers the
  `state_referenced_locally` warning, and the repo gate requires 0 warnings.
  Fix without an ignore comment: own the state in the parent and make the child
  a controlled input (`value` + `oninput` + callback) — the same rule already
  learned for the composer inputs.

## Session: Desktop tab shortcuts (task 003)
- Tab switching uses a two-key sequence: `G` then `N` / `G` then `A`, with an
  800 ms pending window. A bare letter key would steal typing, and Cmd/Ctrl+1
  is taken by the browser tab bar, so a sequence is the safest option here.
- Any single-key shortcut handler must guard on all of: `metaKey || ctrlKey ||
  altKey`, `isComposing` (the app has es/pt input, and a pending IME
  composition fires keydown with `key === 'Process'`), and the event target
  being INPUT/TEXTAREA/SELECT/contenteditable.
- The pending key must be cleared by the timer, by the next first key, and by
  the previous clear call — otherwise a stale `G` can activate a shortcut
  seconds later after the user moved on.
- Kbd hints use `hidden ... sm:inline-flex`, which hides them on phones by
  width. The alternative is a `(pointer: fine)` media query if hints must also
  disappear on touch tablets.
- `aria-hidden="true"` on the kbd span plus `aria-keyshortcuts="G N"` on the
  button gives screen readers the shortcut without repeating the hint.
- Verified only through SSR output (`curl | grep`): keydown behaviour itself
  cannot be checked without a desktop browser session.

## Session: Universal tab shortcuts + hashtag tags (task 004)
- NO plain `Ctrl`/`Cmd` + digit web shortcut is possible. Chrome's own docs list
  "Jump to a specific tab — Ctrl + 1 through Ctrl + 8" (and `Ctrl+9` last tab)
  for Windows, Linux and macOS, and Firefox and Safari bind the same family.
  The browser consumes the key, so the page never sees it. Every letter is also
  taken with plain Ctrl/Cmd (select all, bookmarks, omnibox, new tab, print...).
  `Ctrl`/`Cmd` + `Shift` + `1/2` is unbound in Chrome, Edge, Firefox and
  Safari on all three desktop platforms — that is the "universal" chord.
- When a shortcut needs the platform primary modifier, detect it at runtime
  (`navigator.userAgentData.platform` → `navigator.platform` → UA string) and
  set the state in `onMount`. Doing it during SSR renders the wrong symbol and
  causes a hydration swap; the `apple` state starts false, so SSR emits the
  Control variant and flips after mount.
- Windows `AltGr` sends `ctrlKey: true, altKey: true`. Any Ctrl chord must
  require `!altKey` or it fires while the user types `!`, `@`, or `€`.
- A "hashtag at the end" parser must walk backwards from the end of the string,
  otherwise the first match in the text wins. Anchoring the last token with `$`
  and looping on `rest.slice(0, m.index)` handles a whole trailing run.
  Requiring `(?:\s|^)` before `#` is what stops `url.com/#anchor` from being
  tagged; requiring a letter/digit right after `#` stops markdown headings.
- `exec()` without the `g` flag returns the first match, never the last. With
  the `$` anchor it matches the final token, which is what the backwards walk
  needs.
- When a route clears a child table after `updateNote()` returned the row, the
  returned object still holds the old child array. Assign `note.tags = []` after
  the clear or the API answers with stale data (caught by a live edit test).
- Test notes for hashtag and tag work must be deleted through the API after the
  run, and the user's real notes must be identified by content before any
  cleanup query.

## Session: Auto-growing composer (task 005)
- Auto-growing a textarea in Svelte 5 needs `height: auto` before reading
  `scrollHeight`, otherwise the element can only grow, never shrink:
  `el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'`.
- The input in this app is controlled, so the value changes from the parent
  (voice input, clearing after save, `onQuestion` from Ask). Growing only in
  `oninput` misses every one of those. An `$effect` that reads the value prop
  and calls the resize helper catches all of them.
- The textarea is remounted when the view switches, because both inputs live in
  separate `{#if}` branches. The resize effect must also depend on the element
  ref: `autosize()` reads `field`, so `$effect` tracking `field` re-runs after
  the new element is bound.
- `max-h` and an inline `height` can disagree: the inline height may be 2000px
  while `max-h-[45dvh]` clamps the layout. That is the desired result, the
  textarea scrolls internally past the cap.
- A fixed-position bar that can grow needs the page to reserve matching space.
  A `ResizeObserver` on the bar root writing `--composer-h` to `:root`, plus
  `pb-[calc(var(--composer-h,4.5rem)+2.5rem)]` on the content wrapper, keeps the
  last entry visible. Always give the variable a fallback: it is undefined on
  the first paint. This also covers bar-height changes that are not typing, such
  as the dashed hashtag chips appearing.
- Shift+Enter for a line break while keeping Enter as submit preserves the
  existing keyboard habit once a multi-line box allows newlines at all.

## Session: Optimistic note save (task 006)
- A "slow save" was not the save. `POST /api/notes` returned in 65 ms; the wait
  was the follow-up `GET /api/notes`, which awaited `ensureTags()` and
  `ensureIndexed()`. Never await model or embedding work on a list endpoint.
- A best-effort background pass MUST record what it already tried. `ensureTags`
  re-tagged the same notes on every request, because a model that cannot
  produce parseable output leaves the note untagged and the next request sees it
  as missing again. The result was an infinite generation loop: the vite process
  at ~400% CPU and every request queued behind inference, which looked exactly
  like a slow page. A per-process `attempted` set fixed it; verify such loops by
  sampling `ps -o %cpu` before blaming the request path.
- `ensureIndexed()` reset its single-flight promise only in `.catch`, so after
  one successful pass it returned the cached resolved promise forever and no
  note created later ever got a vector. Those notes were invisible to Ask
  retrieval. A cache-check pass must reset in `.finally`.
- Detecting a wrong value in the response is not enough: `updateNote()` returned
  the row before the caller cleared its tags, so the API answered with the old
  array until `note.tags = []` was assigned after the clear.
- `crypto.randomUUID()` is unavailable outside a secure context. The app is
  served over plain HTTP on the tailnet, where it is `undefined` and any call
  throws. Use `Math.random()`-based ids for client-side temporary records.
- In Svelte, `textErr` was assigned in three places and never rendered, so save,
  delete and load failures were completely silent. An error state that is not in
  the template does not exist.
- Optimistic UI needs a rollback: remove the temporary entry, restore the text
  the user typed, and show the error. Keep the parsed tags on the optimistic
  entry so the chips appear immediately.
- Running transformers.js inference on Node's main thread means any request
  arriving while the model generates waits. When the app feels slow, check
  whether another endpoint is busy generating before optimizing the endpoint
  the user complained about.

## Session: Tag pages (task 007)
- A chip that filters should be a real `<a href>`, not a button with a click
  handler. SvelteKit intercepts same-origin links, so it stays a client-side
  navigation, and middle-click, "open in new tab" and no-JS rendering come for
  free. `encodeURIComponent` the tag: tags can hold spaces, `#` or non-ASCII
  letters.
- SvelteKit route params arrive percent-encoded, so decode before using them as
  a tag to compare against what is stored.
- A filtered query should not reuse the paginated timeline: `listNotes(500)`
  silently hides older matches. `listNotesByTag` joins `note_tags` with no
  LIMIT, and `withTags` still attaches every card's chips.
- A tag request must skip the background `ensureIndexed`/`ensureTags` passes.
  They only exist to catch up the main list, and on a filtered page they are
  pure CPU cost.
- Reusing `Timeline` on a second route needed no prop changes beyond `lang`,
  which the new page reads from the same `fermentario.config` localStorage entry
  the main page writes. `invalidateAll()` is the simplest way to refresh a page
  whose data comes from a load function after a delete or edit.
- Verified the chip link and the filtered page through SSR output (`curl | grep`),
  since chips are rendered client-side only on the main page.

## Session: Load more pagination (task 009) and configurable summary prompt (task 008)
- Cursor pagination needs the tiebreak column. Ordering by `created_at DESC`
  alone skips or repeats notes saved in the same millisecond; the cursor must be
  `(created_at, id)` and the condition `created_at < ? OR (created_at = ? AND id < ?)`,
  with `id` compared as text because it is the primary key.
- Fetch `limit + 1` to compute `hasMore` instead of a second COUNT query.
- Remove the old listing helpers when replacing them. `listNotes(500)` had a
  hard cap and `listNotesByTag()` had none; keeping both meant two ways to list
  notes and the cap was one edit away from coming back.
- A "load more" pass over the whole table to find a few missing rows does not
  scale: `ensureIndexed()` used `listNotes(100000).filter(...)` plus
  `allVectors()`. `LEFT JOIN note_vectors WHERE v.note_id IS NULL LIMIT n` makes
  the per-request cost constant.
- Shared paginated state belongs in one place. `NotePager` in a `.svelte.ts`
  module (runes in class fields need that suffix) is used by both the timeline
  and the tag pages; the tag instance filters appended pages by tag so a
  mismatched response cannot mix unrelated notes in.
- Optimistic prepend plus cursor pagination compose safely: new notes are newer
  than the cursor, so later pages never repeat them. Delete and edit must patch
  the local list instead of refetching, or an accumulated list collapses back to
  one page and the scroll position is lost.
- A quiet background refresh must patch known notes and ignore unknown ones
  (`sync()`); fetching page one and assigning it to the list is a trap.
- Grouping by day with `list.filter((x) => x.day === day)` inside the day loop
  is O(days × notes) per render. Build a `Map` in one pass and iterate the
  entries. Key the `{#each}` by the note id so appending a page does not remount
  every card.
- Any server-side prompt or option that changes the output must be part of the
  memo/lock key. A `promptHash()` in the key stopped a custom-prompt recap from
  being served from the default-prompt memo for the same week.
- Task numbering collides when the user adds a task mid-session. The pagination
  task was renumbered 008 → 009 (file renamed with `mv`, content untouched) so
  the new `008 Configurable summary prompt` kept its number.
- A stored per-week artifact (the weekly recap) is shared across prompts, so a
  changed prompt only takes effect on Re-brew. Say so in the notes rather than
  adding a schema column for it.
## Session: Duplicate Ask card fix
- The Ask thread rendered every answer twice: `handleAsk` appended the finished
  answer to `asks` and never cleared `answer`, so AskTab's history loop AND its
  live block (`{#if answering || answer}`) both matched. One flag caused it.
- Rule for live-to-persisted handoff: when a streamed result is committed to
  history, clear the live state in the same branch, and only clear it when the
  commit actually happened (`entryId` present and text non-empty). Otherwise a
  failed persist silently deletes the answer from the screen.
- The client built the history entry from the streamed buffer and ignored the
  `full` field the server already sends in the `done` event. Prefer the server's
  final text so the card and the stored row cannot diverge; add the field to the
  event type when you start using it.
- SSE verification writes real rows: `POST /api/chat` inserts into ask_history
  before the done event. Delete those test rows through `DELETE /api/asks/[id]`
  after checking, and match on the exact questions used in the test.
- Optimistic entries live under a temporary id, so the success path must swap
  them by that id. `patch(saved)` matches on the *server* id and therefore
  matched nothing: the card kept `pending: true` forever, and because the 4 s
  quiet refresh only runs when no entry is pending, the stale card also blocked
  the refresh that would have fixed it. Symptom looked like "the note saved but
  the spinner never stops, and a reload fixes it".
- Keep `patch` (match by a note's own id, for edits) and `replace(fromId, note)`
  (swap by a different id, for the optimistic handoff) as separate methods. Two
  id semantics in one method is how this bug happened.
- A quiet refresh should also drop temp cards the server does not know, so a
  POST that died mid-flight cannot leave a permanent placeholder.

## Session: Ask thread newest-first
- Order lives in three places and all three must agree: the SQL in
  `listAsks()` (`ASC` was the bug), the client's append
  (`asks = [...asks, entry]` pushes the newest answer to the bottom), and the
  position of the live/streaming card. Changing only the SQL moves the whole
  history to the top while new answers still stream at the bottom and then jump.
- A live card that is replaced by a saved card must render in the same position
  in both states. Moving it above the history loop makes the handoff in-place.
- The old auto-scroll effect (`scrollTop = scrollHeight`) only tracked
  `threadEl`, so it ran once on mount and never followed new entries. Track a
  key derived from the newest entry id (plus "streaming") in a plain, non
  reactive variable: a `$state` tracker would re-trigger its own effect, and
  scrolling only on a real change leaves a user reading history undisturbed.
- Verify ordering with two throwaway asks and compare the returned array against
  a client-side sort; delete them through `DELETE /api/asks/[id]` afterwards.

## Session: model label, database export, stop an answer
- The select in the Models modal was labelled "Summary model" but it is the one
  chat model used by BOTH the weekly recap and Ask (`api/chat` never picks a
  model; it uses the single `activeChatModelId` slot). Renamed to
  "Summary & Ask model", with the 1.5B detail changed from "better summaries" to
  "better answers & recaps". The MiniLM row is the embedding model: it only
  turns text into vectors for retrieval, it never writes an answer.
- Downloading a SQLite database that runs in WAL mode by copying the main file
  hands out a stale copy, because recent writes sit in `-wal`. Run
  `PRAGMA wal_checkpoint(TRUNCATE)` first, then stream the file. Verified the
  download with `PRAGMA integrity_check` and row counts.
- To stop a streaming answer: pass an `AbortSignal` into `chat()` and throw from
  the `TextStreamer` callback when it is aborted. The callback runs between
  decode steps, so unwinding the generation loop does not corrupt the ONNX
  session; call `resetModel('chat')` afterwards so the next ask loads a clean
  pipeline. transformers.js has no generation-level abort hook.
- A cancelled answer must never be persisted: `api/chat` checks
  `request.signal.aborted` after `chat()` resolves and skips `insertAsk`, so a
  partial reply cannot reappear later as a finished history entry.
- Enqueuing on an aborted `ReadableStreamDefaultController` throws. Wrap
  `sseEvent` and `close()` in the route's catch/finally when a client can
  disconnect mid-stream.
- The client must distinguish a user cancel from a failure: keep the partial
  text, mark it "stopped — not saved to history", and skip the error toast. The
  composer's Ask button becomes Stop while `answering` is true.

## Session: Import database (task 011)
- Never swap the database file while the server holds it open: the process
  keeps writing to the deleted inode. Restore by `ATTACH`ing the upload to the
  live connection and copying the tables through it in one transaction.
- `db.exec()` does NOT bind parameters. `ATTACH DATABASE ? AS backup` in `exec()`
  silently attaches an empty temporary database (NULL/empty filename) and the
  failure appears much later as "no such table: backup.notes". Use
  `db.prepare(...).run(path)` or inline the path with quotes escaped.
- A transaction spanning an attached WAL database commits into the main WAL
  only. Nothing else sees the change — not another SQLite connection, not the
  file — until a checkpoint. `wal_checkpoint(TRUNCATE)` right after the import,
  or the next download hands out the previous contents. This is the same reason
  the export checkpoints first.
- A read-only SQLite connection that cannot read the WAL reports the last
  checkpointed state, which looks exactly like "the write did not happen".
  Verify through the app's own API, or force a checkpoint, before concluding
  that a write was lost. This cost two false conclusions.
- SQLite opens files lazily: a text file or a truncated database throws on the
  first read, not on `new Database(...)`. Wrap the whole validation block
  (open, `quick_check`, schema query) and answer 400 with the real reason;
  reserve 500 for the apply phase.
- Deleting an uploaded temp file is not enough. Opening it creates `-shm` and
  `-wal` siblings next to it; unlink all four suffixes or the data dir fills
  with orphans.
- Deleting `notes` cascades into `note_tags` and `note_vectors`
  (`foreign_keys = ON`), so the import only needs four DELETE statements, and
  the children must not be emptied first.
- `notes_fts` is a regular fts5 table, so it can be repopulated with
  `INSERT INTO notes_fts (content, note_id) SELECT content, id FROM notes`
  after the import. (`'rebuild'` is only for external-content tables.)
- The summary memo lives in module state, so the import could not clear it
  from the route; it moved to src/lib/server/summary-cache.ts.
- zsh aborts a whole command line when one glob has no match
  (`rm data/import-*.db-journal` killed the other deletes). Pipe `ls` into a
  loop when a file may not exist.

## Session: focus composer shortcut
- `Ctrl`/`Cmd` + `L` is address-bar territory in Chrome, Edge, Firefox and
  Safari, exactly like the tab digits, so the page never sees it. `Ctrl`/`Cmd` +
  `Shift` + `L` is unbound everywhere and reuses the guard chain already written
  for the tab shortcuts: platform modifier, `shiftKey`, `!altKey` (AltGr on
  Windows reports Ctrl+Alt), `!isComposing`, no modal open, not already inside
  an editable element.
- The Composer renders one of two textareas in different `{#if}` branches, so a
  single `id="composer-field"` is unique in the DOM at any moment and the same
  `getElementById` + `focus()` + `setSelectionRange(len, len)` works in both
  views without passing refs across the component boundary. Caret at the end
  continues the sentence; selecting all would be replaced by the first keystroke.
- Platform symbols belong in the placeholder as plain text (a placeholder cannot
  render the `Kbd` component), and the page's existing `apple` flag is passed
  down for it. Interim speech text replaces the whole placeholder, so the hint
  disappears while dictating.

## Session: Restore UX (task 012)
- A destructive action needs a confirm gate that names the file and states
  exactly what is lost and that it cannot be undone. A warning paragraph under
  the button is not a gate: one click replaced the journal.
- Long blocking requests need real phases, not a spinner. The import already had
  five steps, so `POST /api/import` became an event stream and each step emits
  its event immediately before running. Open the stream BEFORE reading the
  request body, otherwise the slowest part (a big upload) is invisible.
- Emit phases from inside the transaction, not only between calls: the FTS
  rebuild is a separate statement, so `search` can be reported while the
  transaction is still open, and a failure there still rolls back.
- "Nothing appeared to happen" after a data replacement usually means the
  refresh happened behind a closing modal. Confirm the result in the open UI: a
  toast with the real counts from the server, not a silent refetch.
- Generalize the toast (`{ text, tone }`) instead of adding a second success
  element next to the error one. Reuse the /api/chat SSE reader shape.
- REGRESSION CAUGHT BY A COUNT CHECK: rewriting the import route dropped
  `DELETE FROM notes_fts`. FTS5 tables have no foreign key, so deleting from
  `notes` does not clear the index: every restore stacked another copy (4 notes,
  13 index rows) and a deleted note stayed searchable. Assert
  `count(notes_fts) === count(notes)` after any restore, and that a known
  deleted phrase no longer matches.

## Session: Heatmap + copy loaded notes (task 013)
- `navigator.clipboard` needs a secure context. Over plain HTTP (the tailnet URL
  the app is actually used on) it is `undefined`, so every copy path must handle
  it. The fallback is a dialog with the text pre-selected plus a Blob download;
  `document.execCommand('copy')` on the selection still works there.
- When copying notes, append the tags: task 004 strips trailing hashtags out of
  the stored content, so a copy of `content` alone silently loses them.
- Show what a "copy everything loaded" button will copy. The loaded count and
  the server total differ as soon as Load more is used, so the label must come
  from the pager, not from `countNotes()`.
- Daily counts: `SELECT date(created_at/1000,'unixepoch','localtime') … GROUP BY
  day` in one query, and fill the zero days on the client. `localtime` matches
  the `en-CA` day keys used everywhere else only because server and browser share
  a machine; a remote deployment must pass the zone in.
- A calendar grid per month needs leading blanks computed from the weekday of
  day 1 (`(getDay() - FIRST_WEEKDAY + 7) % 7`) and a trailing partial week.
- Heatmap cells as `<button tabindex="-1">` satisfy the a11y rules for click
  handlers while keeping thousands of cells out of the tab order. Plain
  `<span on:click>` triggers two warnings, and the gate requires zero.
- THIRD time: a direct SQLite read showed pre-checkpoint counts and looked like
  data loss. Trust the app's API or checkpoint first; a separate connection that
  cannot read the WAL only sees the last checkpoint.
- Heatmap defaults that read wrong: `bg-stone-100` for a zero day is nearly
  invisible at 12px against the page background (empty days vanished), so use
  `bg-stone-200` for the neutral step and keep amber for the first count bucket.
- Month groups are built ascending and then `reverse()`d, because reversing
  during the build loop makes the cursor walk backwards. Newest-first means the
  latest days are in the first column and the scroll container starts there for
  free.
- A month label row needs a "last labelled month" variable, not just "month of
  this column": every January column has a January day, so the naive version
  printed `Jan Jan Jan ...`. Verify label rows by reading the rendered sequence
  out of the SSR HTML, where duplicated labels are obvious.
- A continuous year grid: start on the Monday on/before 1 January, end on the
  Sunday on/after 31 December, and compare day keys as strings to mark future
  days. Test the leap year too (366 cells, 53 columns).
- Name the action's scope on the button ("Copy all", not "Copy") and keep the
  exact count next to it, because "all loaded" is a different set from "all
  stored" once pagination is involved.
- A year cannot tile a 7-row grid: 365 = 52×7+1 and 366 = 52×7+2, so a
  "complete rectangle" either needs the slack at the end of the last column or
  calendar alignment with padding days from December at the top left. State the
  arithmetic when the choice is a layout preference.
- Sequential packing (7 days per column from 1 January) gives a flush top-left
  edge and a short final column, at the cost of weekday meaning per row. Drop the
  weekday row labels with it rather than leave labels that lie.
- `bg-transparent` plus an inset ring reads as "no square" at 12px. Anything that
  must still look like a filled cell needs a fill colour; a 98-cell block of them
  was the real reason the heatmap looked misaligned.
- Count rendered cells per style from the SSR HTML and add them up against the
  year's day count. It catches padding, double-counting (a legend swatch shares
  a class with grid cells) and missing cells in one step.
- Two neutral styles for "no data" (past empty vs not yet) make a heatmap look
  broken even when each style is individually fine. Use ONE style for every
  zero-count cell, and move the distinction into the tooltip text where it costs
  no visual noise. The cost of losing the "where does the year end" cue is worth
  naming out loud rather than solving with a second colour.
- When a marker must not disturb a uniform scale, change the marker's opacity
  (`ring-stone-900/50`) instead of adding a fill: solid `ring-stone-900` on a
  12px cell reads as a second data colour and competes with the heat scale.
- Mark a single cell by comparing its date key with a precomputed `todayKey`
  rather than a `Date.now()` comparison inside the loop, and keep the marker out
  of `shade()` so the scale stays testable. Explain the marker in the legend, the
  `aria-label` and the tooltip, otherwise it is decoration nobody understands.
- "Follow the configured language" can mean the FORMAT, not the words. Using
  `toLocaleDateString(locale, …)` gives per-language month names, separators and
  ordering with no translation table, which is what was wanted here; keep
  relative labels like "Today" as literals until the whole UI is translated.
- Keep the machine key stable and localize the display: grouping compares and
  `{#each}` keys stay the ISO day, so a language change cannot merge, split or
  reorder day groups. Derive "yesterday" with `setDate(-1)`, not
  `Date.now() - 86400000`, which breaks across DST.
- A relative day label goes stale at midnight. A 60 s tick that only recomputes
  the day keys fixes it without re-grouping the list.
- Do not predict `Intl` output: pt-PT short dates are numeric
  (`22/09/2026`), not `22 set 2026`. Check the three locales before writing a
  plan that claims a specific string.

## Session: Remove a tag from a note (task 014)
- A button cannot live inside an `<a>`: wrap the chip in a `span.group` with the
  link plus the × button as siblings. Reveal it with `group-hover:opacity-100`
  plus `focus-visible:opacity-100`, otherwise the control is keyboard-invisible.
- Model a single-relation change as its own sub-resource
  (`DELETE /api/notes/[id]/tags/[tag]`) instead of another field on the note
  PATCH. Tags are not part of the text, the FTS row or the embedding, so the
  operation must not be able to touch them by accident.
- Normalise the tag on the way in (trim + lowercase) exactly as
  `setNoteTags` stores it, otherwise a chip click with a different case 404s.
- If a tag page passes its own tag to a removal handler, the note must leave the
  filtered list; check the remaining tags and fall back to `pager.remove(id)`.
- INCIDENT: after a Vite module reload re-evaluated db.ts, the dev server
  returned 500 on every database request with `SqliteError: disk I/O error` at the
  `journal_mode` pragma, while a separate process opened the same file fine
  (`integrity_check: ok`, empty `-wal`). The old orphaned connection wedged the
  process. Restarting the dev server fixed it and no data was at risk. When a
  pragma on a healthy file throws, suspect the process, not the database, and
  verify the file from a second connection before doing anything destructive.

## Session: Download without navigating (task 015)
- SvelteKit already ignores same-origin `<a download>` links: `get_link_info`
  sets `download` only when the origin matches and the attribute is present
  (`utils.js:150`), and the click handler returns early on it (`client.js:2742`).
  So "the SPA router navigated" is not the explanation for a reloading download.
- iOS Safari ignores `download` on a same-origin URL often enough to turn the tap
  into a real navigation. The reliable pattern is fetch → `blob()` →
  `URL.createObjectURL` → click an anchor with the filename.
- When injecting that anchor, append it to the DOM (Firefox ignores clicks on
  detached nodes) and add a `stopPropagation` click listener, or SvelteKit's
  document-level handler intercepts the synthetic click too.
- Exclude the runtime data directory from the dev watcher
  (`server.watch.ignored: ['**/data/**']`). The SQLite files live in the project,
  so every note write is a file change the dev server does not need to care about.
- Changing `vite.config.ts` restarts the dev server. A vanished log file is
  normal after a reboot or a cleanup; check for the process before assuming the
  app is broken, and verify the database from a second connection first.

## Session: Draft survives navigation (task 016)
- Any client-side navigation unmounts the page and drops its `$state`. A
  composer's unsaved text therefore needs to live outside the page component.
- `sessionStorage` is the right store for a per-tab draft: it survives SPA
  navigation and a full reload, and dies with the tab. A module-level `$state`
  store is simpler but is lost on reload.
- Restore in the mount `$effect`, write on every keystroke through the existing
  `onText` / `onQuestion` callbacks, and clear on a successful save. Do not
  clear on navigation — that is the whole point.
- The composer needed no change: it already sends every keystroke up to the
  page, so the draft store only had to be wired into the page's callbacks.

## Session: Layout consistency (task 017)
- When unifying widths, standardise on the width the majority already uses, not
  on the one outlier. Four of five containers were `max-w-2xl`; I widened the
  majority to the outlier's `max-w-5xl` and left the composer behind, which made
  the bar narrower than the page. The user rejected it immediately.
- A fixed bottom bar must match the page width, or the layout reads as broken.
  Check the bar against the page after any width change.
- A data-dense view (the 53-column heatmap) should scroll inside its container
  rather than dictate the page width. `overflow-x-auto` already existed.
- Document the system in `docs/DESIGN.md` and link it from `AGENTS.md` next to
  the other doc pointers, so the next width change starts from the document
  instead of from memory.
- Verify widths by grepping the rendered HTML for the container class, not by
  reading the source: the tag page still had `max-w-5xl` after I thought I had
  changed it, and only the SSR output revealed it.

## Session: Tauri plan and the web regression baseline (task 018)
- **Passing any option to `sveltekit()` makes the plugin ignore
  `svelte.config.js` entirely.** `vite.config.ts` passed `compilerOptions`
  inline, so the `kit.adapter` in `svelte.config.js` was never read. The dev
  server did not care — adapters are not needed in dev — so the app looked
  healthy, but `pnpm run build` printed "No adapter specified" and wrote
  nothing to `build/`. The repo has never had a deployable production build.
  A green `pnpm run build` is not proof that a build exists: check that
  `build/index.js` is actually there.
- **The inline options are flat, not nested under `kit`.** `split_config()`
  keeps only the keys listed in `kit_options`, which are the *contents* of
  `kit` (`adapter, alias, appDir, csp, csrf, embedded, env, experimental,
  files, inlineStyleThreshold, moduleExtensions, outDir, output, paths,
  prerender, router, serviceWorker, typescript, version`). Passing
  `kit: { adapter }` puts the wrapper through to vite-plugin-svelte and drops
  the adapter with no error at all. Passing `adapter` directly works. I hit
  this because I assumed the nested shape, and only reading
  `node_modules/@sveltejs/kit/src/core/config/options.js` settled it.
- **"SQLite" is not one thing.** The system `sqlite3` CLI on this machine has
  no FTS5 at all: `select count(*) from notes_fts` fails with `no such module:
  fts5`. better-sqlite3 bundles its own build, which is why the app works. The
  gate for a WebAssembly engine is therefore not "does FTS5 exist" but "does
  this exact DDL execute", porter tokenizer included:
  `CREATE VIRTUAL TABLE notes_fts USING fts5(content, note_id UNINDEXED, tokenize = 'porter unicode61')`.
- `notes_fts` is a standalone virtual table with **no triggers**; application
  code maintains it. That is why a dropped `DELETE FROM notes_fts` during the
  import rewrite left stale search hits, and why any new mutation path has to
  assert `count(notes_fts) == count(notes)`.
- A golden file must be built from a **frozen synthetic fixture**, not from
  `data/fermentario.db`. The real database is unstable (every new note changes
  the golden and hides a real regression) and it would put personal journal
  text into every diff.
- **Mask volatile values once, at serialization time, not when recording.**
  Masking inside the request helper left `updated_at` unmasked, because the
  value only becomes known as runtime *after* the response that carried it. The
  temp directory also leaked in through `/api/status`'s `modelCache`.
- A regression test that dies with a `TypeError` instead of reporting the bad
  response is not a test. Assert the shape at each step and print what was
  recorded before exiting.
- `GET /api/notes` fires `ensureIndexed()` and `ensureTags()` in the background,
  and both call transformers.js, which downloads weights when the cache is
  empty. A test against an empty cache silently pulls 22 MB per run. A
  test-only `--import` guard that rejects the Hugging Face hosts is enough; the
  routes already swallow those failures.
- SvelteKit rejects a form POST whose `origin` does not match, so the import
  test has to send one. That protection is worth keeping — satisfy it in the
  test rather than disable it.
- The app already renders an empty shell: no note text and no tag name appear in
  the HTML of `/`, `/heatmap` or `/tags/<tag>`. Verified, not assumed. It means
  moving to SPA mode cannot regress the web app's visible output, and it means
  only a real browser test can cover those pages, because a status-200 curl
  cannot see a `load` function that now runs in the browser.
- This directory is not a git repository, so "the diff is empty" is not an
  available acceptance criterion. Use a `shasum` of the files that must not
  change.
- `tauri init` did **not** add `@tauri-apps/api` or `@tauri-apps/cli` to
  `package.json`, and left `identifier: "com.tauri.dev"` in `tauri.conf.json`
  and `name = "app"` in `Cargo.toml`. Check what a scaffolding tool actually
  wrote instead of assuming it did the whole job.
- `tauri init` flag names: `-A` is app-name, not `-n`. `-W` window-title,
  `-D` frontend-dist, `-P` dev-url, and `before-dev-command` /
  `before-build-command` have no short form.
- adapter-static writes to the `pages` option, which defaults to `build`. It is
  settable, so `pages: 'dist-static'` keeps the Tauri build from clobbering
  adapter-node's `build/`. The kit-level `outDir` needs separating too
  (`.svelte-kit/output-static`), or the two builds share one intermediate
  directory.
- `csr: true` passed flat to `sveltekit()` is enough for SPA mode. The Tauri
  docs say to add `export const ssr = false` to `+layout.ts`, which would touch
  shared source. A real build confirmed `csr: true` produces
  `dist-static/index.html` with no source change at all.
- This machine's `java` on PATH is 1.8, which is too old for Tauri v2 Android.
  Android Studio ships JDK 21 at
  `/Applications/Android Studio.app/Contents/jbr/Contents/Home`; point `JAVA_HOME`
  there instead of installing anything.
- A new page that reads `window`, `navigator` or `document` **at component
  init** 500s on the web app, because the web app still server-renders. Put
  every such read in `onMount`. Watch out for the quiet version of this: Node 24
  has a global `navigator`, so `navigator.hardwareConcurrency` does not throw
  during SSR — it silently renders a wrong value into the server HTML.
- In runes mode a plain `let` is not reactive. A diagnostics page whose rows are
  collected in `onMount` renders empty with a plain array, and pushing to it
  needs `rows = rows` after the push for the template to update.
- `tauri android init` needs a JDK 17 or newer on `JAVA_HOME`. It is not enough
  to have `java` on the PATH, because the default here is 1.8.
- `csr` is a **page option**, not a `kit` config option. `kit_options` does not
  contain it, so `csr: true` passed to `sveltekit()` is forwarded to
  vite-plugin-svelte and rejected with "invalid plugin option `csr` in inline
  config". I claimed it worked because the static build still succeeded — and
  it did, but for the wrong reason: nothing in this app sets `prerender`, so
  adapter-static emitted only the `index.html` fallback, which is a working SPA
  on its own. A green build hid an option that was never applied. Read
  `kit_options` before naming a kit option, and do not trust a build that
  succeeds while warning about an option.
- That accident turned out to be the answer: **SPA mode needs no source change
  at all here.** adapter-static's `fallback: 'index.html'` alone gives the
  Tauri build a client-routed app, so `src/routes/+layout.ts` was not created.
- I then tried the documented `export const ssr = false` and the smoke test
  caught what my earlier "no visible change" claim missed. It changes
  `/tags/<unknown>` from **404 to 200** and strips all server-rendered markup.
  An empty-shell observation is evidence about *content*, not about status codes
  or HTML. Reverted.
- `tauri android dev` **hides a missing client data layer.** The dev server is
  still a SvelteKit server, so it serves the `+server.ts` API routes and the app
  on the device quietly talks to better-sqlite3 in Node. A release build has no
  server at all. Test the Android app with a built APK, never with `android dev`.
- A blank white window in the emulator means the WebView loaded nothing, not
  that the app is broken. The evidence is in logcat: `Tauri/Console` printing
  `File: chrome-error://chromewebdata/`. Two causes here: Vite was bound to
  `[::1]:1420` because `host: host || false` left it false when
  `TAURI_DEV_HOST` was unset, and `localhost:1420` inside an emulator points at
  the emulator. The emulator reaches the host through `10.0.2.2`, so
  `src-tauri/tauri.android.conf.json` sets that dev URL and the dev server binds
  every interface.
- `pnpm test` tests whatever is in `build/`. Running `test:web:update` without
  rebuilding captured a 404 for `/diagnostics` in the golden, because the build
  predated the route. The update script now builds first, and the gate order in
  `AGENTS.md` is explicit.
- A **Tauri debug APK still points at `devUrl`**. It installs and launches
  fine, then shows `Failed to request http://localhost:1420/`. There is no
  `--no-dev` flag on `tauri android build`; the way to get a self-contained
  debug APK is to clear the dev URL in the build config:
  `tauri android build --apk --debug --config '{"build":{"devUrl":null}}'`.
  Always test the Android app that way — a debug APK is otherwise just a
  remote browser pointed at a dev server that is not there.
- An Android emulator reaches the host through `10.0.2.2`, so
  `src-tauri/tauri.android.conf.json` overrides `build.devUrl` to
  `http://10.0.2.2:1420`. A physical device needs it overridden with its LAN
  address on the command line. The Tauri config schema rejects unknown keys, so
  a `"//"` comment inside it fails the build.
- The diagnostics page found a bug in itself the moment it ran: keying the row
  list on `r.label` threw `each_key_duplicate` as soon as the download progress
  callback reported the same label twice, and the whole list stopped rendering.
  A test page that only works when everything is fine is not a diagnostic. Key
  on a counter, and update the progress row in place.
- Measured on a Pixel 9 AVD (Android 16, WebView 133, `wv`): **Tauri present**,
  **WebGPU reports "No available adapters"**, `hardwareConcurrency` 4, storage
  quota 3.5 GB, `getUserMedia` and `MediaRecorder` available, and
  `SpeechRecognition` **is** present — the Android WebView does expose
  `webkitSpeechRecognition`, which contradicts the assumption that dictation
  needs a different route. It still has to be proven to work before relying on
  it.
- **`crossOriginIsolated` is false and `SharedArrayBuffer` is absent** on
  Android, even though `app.security.headers` carries COOP and COEP and the
  Tauri source applies them from a code path that is not desktop-gated
  (`protocol/tauri.rs` reads `config.app.security.headers`). So multithreaded
  WASM is not available on Android and onnxruntime will run single-threaded.
  Treat single-thread as the baseline and measure against it, rather than
  assuming the headers worked because they are in the config.
- **The emulator cannot hold the 488 MB model.** Downloading it inside the WebView
  tripped the Android lowmemorykiller, which killed
  `com.google.android.webview:sandboxed_process0` ("min watermark is breached and
  swap is low"), and the app died with it. The evidence is in logcat, not in the
  app: `WINDOW DIED` for the MainActivity and `Process app.fermentario.journal.debug
  has died`. An emulator is not a phone, but this is a real signal that a 488 MB
  model in a WebView is heavy, and it means the tokens/sec measurement has to
  come from a real device or a smaller model.
- A screenshot of the Android home screen means the app is gone, not that the
  screenshot failed. Check logcat for `has died` before looking for a bug in the
  app.
- **A silent fallback to an empty database cost an hour.** `createWasmDb` caught
  the open failure and quietly used `:memory:`, so every WASM read returned
  nothing and 19 of 26 parity checks "failed" for a reason that had nothing to
  do with the queries. Never fall back to an empty store silently: an empty
  journal that looks like it works is worse than a loud failure.
- **sqlite-wasm in Node has no real filesystem.** Its `unix` VFS is a virtual
  in-memory one, so `new oo1.DB('/tmp/x.db', 'c')` *succeeds* and gives an empty
  database. Files have to come in as bytes.
- **A WAL-mode image cannot be deserialized** into an in-memory connection:
  `sqlite3_deserialize` returns `SQLITE_NOTADB` while header bytes 18/19 are `2`.
  Setting `journal_mode = DELETE` first gets past that, and the documented
  import path (`oo1.OpfsDb.importDb`) is browser-only, so it cannot be tested
  from Node. SQL text sidesteps all of it: it runs identically in both engines,
  which is what `scripts/make-seed.mjs` and the app's export emit.
- **oo1's row API has two traps.** `stmt.get()` needs a preceding `step()` and
  then throws "Column index is out of range"; `stmt.get({})` is what returns the
  current row as an object. `prepare()` takes only the SQL text — binding is a
  separate `stmt.bind(values)` call. And `oo1.DB`, not `oo1.Opener`, is the
  constructor in 3.53.
- **BM25 is floating point, so compare ids and order exactly and scores to a
  tolerance.** The two builds differ in the last digits
  (`-6.245083341991583e-8` against `-6.245083341991625e-8`) with identical
  ordering. A test that demands bit-identical scores fails on nothing.
- A parity test that asserts a note is gone after an edit must search for a word
  from *that* note. Searching for "broken chair" proved nothing, because another
  note legitimately contained it.
- **A full disk cost two hours and faked a bug.** The emulator's data partition hit
  90% with 632 MB free, so `adb install -r` started failing with
  `INSTALL_FAILED_INSUFFICIENT_STORAGE` — and because the install was one step in
  a `&&` chain, it failed *silently*: I spent several rounds "fixing" an APK that
  was never on the device, and read a stale diagnostics page as if it were live.
  Check the exit status of every step, and never let a build-and-install run
  quietly skip the install. A nearly full disk also breaks SQLite persistence on
  its own, which is indistinguishable from a VFS bug.
- `console.log` is not forwarded to logcat on Android under Tauri; `console.error`
  and uncaught exceptions are. For a startup fact that has to be readable from a
  terminal, put it on a page — that is what `/diagnostics` is for.
- The main thread needs the **SAH-pool** OPFS VFS. The default `opfs` VFS requires
  a Web Worker, and on the main thread it hands back a database that reads and
  writes perfectly and forgets everything on the next launch. Install it with
  `sqlite3.opfs.installOpfsSAHPoolVfs()` and open with
  `new oo1.DB(file, 'c', 'opfs-sahpool')`. A silent, total data loss is a bad
  enough failure mode that the chosen backend belongs in `/api/status`.
- **`tauri android run` is the command, not `android build` plus `adb install`.**
  `android run` builds the frontend, builds the APK, installs and launches it on
  the device in production mode from `frontendDist`. `android build` keeps
  pointing a debug APK at `devUrl`, which is why it produced
  `Failed to request http://localhost:1420/` and needed a
  `--config '{"build":{"devUrl":null}}'` override that `android run` never needs.
  The user had to point this out; I had built the right pieces and then assembled
  them by hand.
- `tauri init` leaves four visible starter leftovers, all found only by looking
  at the output rather than the source: `<string name="app_name">"fermentario"</string>`
  with the quotes as literal text (init writes a JSON string into an XML resource),
  `Cargo.toml` with `name = "app"` and `description = "A Tauri App"`, a
  lowercase `productName`, and the Svelte logo left at
  `src/lib/assets/favicon.svg` with `static/` holding no favicon at all.
- A page that does not set its own `<title>` inherits the layout's. The homepage
  was the only route without one; `/heatmap`, `/tags/[tag]` and `/diagnostics`
  each had theirs. Compare the routes against each other instead of checking one.

## Session: v0.1.1 release (version align + first push)
- Versions drift: `package.json` was `0.0.1` while `tauri.conf.json` and
  `Cargo.toml` were `0.1.0`. Bump all three together plus `Cargo.lock`
  (`[[package]] name = "fermentario"`), or the desktop bundle reports a
  different version from the web app.
- `.gitignore` did not cover `/data` or `/.cache`, so `git add -A` staged the
  real `fermentario.db` plus `-wal`/`-shm`. Fix the ignore file before you
  stage, then verify with `git add -A --dry-run | grep -E "data/|\.cache"`.
- Gate order matters: `pnpm run check` (0/0) → `pnpm run build` + verify
  `build/index.js` exists → `pnpm test` (28/28 web, 27/27 parity) → `GET /`
  returns 200. `pnpm test` runs against `build/`, so a stale build tests old
  code.

## Session: Heatmap button loading state
- A plain `<a href>` gives no feedback during SvelteKit client navigation: the
  old page stays mounted while `load()` fetches, so the button must show the
  wait itself. Derive it from `navigating` in `$app/state`
  (`navigating.to?.url.pathname === '/heatmap'`) — verified present in
  `node_modules/@sveltejs/kit/src/runtime/app/state/` on Kit 2.70.3. It sets on
  navigation start and clears on settle or failure, so no manual reset path.
- `<a>` takes no `disabled` attribute. Disable with `aria-disabled="true"` +
  `pointer-events-none opacity-40`, and mark `aria-busy`. Swap the `Grid3x3`
  icon for `LoaderCircle` with `animate-spin` (`h-3.5 w-3.5`, same as
  `Timeline.svelte:211`) — no new spacing, color, or type, so `docs/DESIGN.md`
  stays satisfied.
- SSR renders the idle branch (`navigating.to` is null), so `curl | grep` only
  proves `aria-busy="false"` and no spinner class. The pending branch needs a
  real click test in the browser.

## Session: Tauri removal (web-only)
- `src-tauri/` (65 files), `vite.config.tauri.ts`, `src/hooks.client.ts`,
  `src/lib/platform/local-api.ts`, `wasm-db.ts`, `seed.generated.ts`,
  `scripts/make-seed.mjs`, `parity.ts`, `sqlite-gate.mjs` are gone. Kept:
  `platform/journal.ts` + `sqlite.ts` (the Node server imports them),
  `platform.ts` (`isAppleDevice`), `scripts/seed.ts` (test fixture data).
- Deps removed: `@tauri-apps/api`, `@tauri-apps/cli`,
  `@sveltejs/adapter-static`, `@sqlite.org/sqlite-wasm`. Scripts removed:
  `dev:tauri`, `build:tauri`, `seed`, `test:engine`, `gate:sqlite`.
  `pnpm test` is now the web smoke test only (28 checks).
- `vite.config.ts` lost the dead `__LOCAL_DB__` define. The diagnostics page
  lost the Tauri row, the VFS branch (web `/api/status` never returns
  `database.vfs`), and Android-only copy. Tasks 023/024/025 deleted as
  app-only. Standing rule: never suggest commit or push; the user alone
  orders it.

## Session: sections run 023–033 (all done, web unbroken)
- Eleven tasks in order: sections shell + carousel + `G then 1–5` shortcuts
  (hints in config only, never on pills — modifier chords collide with macOS
  capture), To-Do (groups/items/tags), Principles (positional numbering,
  full-order PUT), Library/Influences placeholders, Featured (flag-only PATCH,
  pinned lists, pager excludes), fullscreen editor (same controlled input),
  tag colors (registry + palette keys + shared store), YouTube id-only column
  + click-to-load embed, single-note route reusing all timeline handlers,
  settings FAB + tabbed modal (old modals deleted).
- Migrations via `PRAGMA table_info` + `ALTER TABLE` in `db.ts` (featured,
  video) — verified against a pre-flag database.
- The smoke "DELETE /api/notes/[id]" steps sent GET (no method arg), so the
  golden held 405s and DELETE was never tested. Fixed to real DELETEs and
  added single-note GET/page checks (31 checks). Same mislabeling exists on
  the two tag-DELETE steps — left alone, golden unchanged there.
- Golden updates (`featured`, `video` fields) recorded only after reading the
  diff; `make-fixture` deletes the committed `-shm`/`-wal` sidecars, restored
  with `git checkout` to keep the change set clean.
- Touch drags (pills, principles) and the Ask/config FAB positions need a real
  device to feel; SSR + gates cannot cover them.
- `{@const}` over `$state` re-reads live inside event handlers: nulling the
  state before consuming its snapshot throws on every button. Capture first,
  clear after — always. (Cost a user-caught bug in the To-Do sheets.)
- Modal motion is centralized: `src/lib/motion.ts` (`BACKDROP_MS 150`,
  `PANEL_MS 180`, `PANEL_Y 24`, `motionMs` zeroes under
  `prefers-reduced-motion`). Every sheet/modal fades its backdrop and flies
  its panel up. Same rule as all client motion: gates cannot see it, confirm
  on device.

## Session: To-Do in-progress + db.ts repair
- `todo_items.in_progress` mirrors the note flag: `PATCH` accepts it,
  `listTodoItems` sorts it first, gold tag in both render spots, migration
  verified against a legacy table missing all three newer columns.
- ERROR CORRECTED: an edit to `db.ts` dropped the `position` backfill block
  and left the file syntactically broken (`export const {` fused into the
  migration `if`). Caught by reading the file, repaired immediately, `check`
  green after. Lesson: after every edit to a migration block, read the
  surrounding lines before running gates — a half-applied edit fails in a
  way `check` reports far from the cause.

## Session: drag gestures, tag-safe editing, principles video
- ERROR CORRECTED: the first drag probe booted `build/index.js` without
  `FERMENTARIO_DATA_DIR`, so it ran against the live database and moved the
  first item of a real To-Do group to the end (a temporary "Drag" test group
  was later removed). Lesson: every test boot of the build MUST set
  `FERMENTARIO_DATA_DIR` to a throwaway directory. No exceptions.
- Drag handlers on a tappable pill broke taps: users could not open a list
  because the UI read every touch as drag intent. Fix: pills open on tap,
  drag starts only from a dedicated grip. On task rows, body drag returned
  with capture moved to the first pointermove — capturing on pointerdown
  retargets the click away from buttons, so taps silently stop working. If a
  drag surface also has tappable children, never capture before movement.
- Trailing-hashtag systems: PATCH re-parses the content, so any edit surface
  that sends text back without the `#tags` wipes them. The task edit modal now
  prefills `(subgroup) text #tags`. The notes edit dialog had the sibling bug:
  it re-sent the stored bare video id, which failed URL validation on any
  text-only edit — prefill the watch URL, not the id.
- Validate side values (like a video URL) before mutating anything in a route:
  a 400 after the INSERT left a phantom principle the client never saw.
- Touch drag from a row body cannot be guaranteed: without `touch-action:
  none` present at touchstart the browser claims the gesture as scroll and
  fires pointercancel. A grip with a static `touch-none` is the reliable
  touch target; body drag is for mouse.

## Session: pill layout, recap button, principles grips
- If a flex child looks vertically off in a one-line card, ask what defines
  the line height: our 32px `h-8` ⋮ button set it, so `items-start` looked
  right for the button and raised everything else. `sm:items-center` +
  removing the mobile-only `mt` nudges on desktop fixed it — no magic `mt`
  arithmetic, and multi-line rows stay consistent (everything centres).
- Prefer spatial merging over absolute positioning for corner pills: an
  absolutely-placed comment pill drifted onto the open thread's Add form.
  `ml-auto` inside the last chips row keeps the pill at the same visual
  spot, adds no line, and wraps away cleanly when the chips fill the row.
- A working-but-invisible affordance is not a feature: principles reorder
  was fully implemented (body drag + PUT) but nobody could find it. If a
  gesture has no visible affordance, add one (the standard grip) before
  assuming the code is missing.
- Playwright target by stable handles: done rows carry no `data-item`
  (drag-only attribute), so row locators must fall back to text/role —
  otherwise a valid flow dead-times at `boundingBox` for 30s.

## Session: comments corrected to the one modal standard
- "Standards" means structural identity, not decoration: tasks and principles
  had the same inline thread but the input was inline too, and one tab rode
  left while the other rode right. The user's rule is absolute — comment
  inputs exist ONLY in a modal, and icons sit in ONE position. When a rule
  gets declared, apply it to every surface at once (including the detail
  page), then sweep the codebase for violators instead of patching tabs one
  by one.
- Function-typed props are the modal's contract, not internal state: the
  shared modal posts/deletes through callbacks so the caller keeps its own
  lists, routes and count bookkeeping. Type the delete callback minimally
  (`{ id: string }`) — the full record only invites re-wiring.
- A shared, structurally broader prop type can silently drop to its
  constraint (Svelte `generics` are flaky in tooling). Inheriting the widest
  real type (`created_at: number`, not `string`) plus `Pick`-free minimal
  handler params avoided generics entirely — plain structural types are the
  portable choice.

## Session: notes fold — invented chevron removed, tap-to-toggle instead
- "Toggle" did not license a new control. The user never asked for a
  chevron; "togglable notes" meant the note text itself toggles (tap to
  fold, tap to expand). Inventing visible chrome for an operation that needs
  none adds a placement problem ("random place" on mobile) and a consistency
  problem (conditional rendering made it appear on some cards, not others —
  it looked like it belonged to featured notes). Default to the content as
  the interaction; ask before adding controls.
- Conditional affordances blur into "arbitrary": a control that exists only
  on multi-line rows reads as random when most rows are single-line. If a
  needed affordance varies by content, tie it to persistent, understandable
  rendering (the `… +N more` hint does that) rather than a floating widget
  in icon columns.
- Verify with anchors that SURVIVE the interaction: a live locator keyed to
  text that folding removes (`hasText: 'Second'`) silently resolves to
  nothing after the click, turning "hint present" into a false fail.
  Anchor to content that stays, or snapshot before acting.
- Seeders must match the real write path: `featured` is set via
  `PATCH /api/notes/[id] {featured: true}`, not the create POST body — a
  silently ignored field produces a note that looks like an app bug (missing
  amber border) but is fixture error.

## Session: fold rewrite — measure rendered lines, trust stored folds
- The fold criterion was `content.split('\n').length > 1` — raw newlines.
  Real notes are mostly paragraphs that WRAP without newlines, so the
  toggle existed only on the few newline-shaped notes (read: the featured
  ones). "Show the first line when split into lines" is a data property;
  "show the first rendered line" is a layout property. Toggleability that
  depends on layout must be measured from layout (height vs line-height
  after paint, re-measured on resize), never inferred from source text.
- Two gestures on one card is ambiguity, not convenience: text = toggle and
  a tiny hour link = open left users guessing where to hit. One card, one
  tap action; everything else (open, edit, copy, delete) belongs to the ⋮
  menu. The user confirmed: open lives in the menu.
- Chromium overflows nothing under `-webkit-line-clamp`: `scrollHeight`
  equals `clientHeight` on the clamped box, so a re-measure keyed on the
  folded element silently un-clamped persisted folds after reload. Trust
  what the user persisted — measure only the unfolded state and re-measure
  on expand.
- Fixtures must contain the real-world shape: past verifications used
  newline-rich notes and passed, while the user's paragraph-shaped notes
  had no toggle at all. Seed the "ordinary" case (plain long paragraph),
  not the convenient one.
- Fitest fields: `featured` is PATCH `/api/notes/[id] {featured:true}` —
  the create POST body silently ignored it.

## Session: fold persistence — one storage key, two mounted timelines
- Per-instance UI state + a shared storage key = last-writer-wins. The home
  page mounts TWO timelines (featured section + history) that can hold the
  same note ids; each kept its own fold map over the SAME
  `localStorage` key, so a fold in one instance silently overwrote the
  folds the other instance had made. When a component can be mounted
  multiple times at once, key-backed state must live at MODULE level (one
  record, loaded once, pruned only by explicit user action) — never
  per-instance.
- Storage loads must not prune: the older version re-parsed storage on
  every notes change and intersected with ids visible to THAT instance,
  dropping folds the instance could not see. Loading is a merge; only an
  explicit undo (expand) deletes.
- Reproduce complaints at the data level, not the demo level: seed the
  user's shapes (featured-note-in-two-lists, paragraph notes) and the
  exact gesture ORDER they did (featured first, then ordinary) — the old
  verifications folded only inside ONE instance and could not see the
  clobber.

## Session: note comments restored — uncommitted work has no archaeology
- "It's not in git" only proves it is not in COMMITS. This session's
  uncommitted branches can rise and die invisibly: a later edit can revert
  earlier uncommitted work and no diff will ever show it. The note comment
  button fell exactly through that hole — I searched committed history for
  the feature, found none, and concluded it never existed; the user (who
  watched it exist) got steamrolled. When a user says a feature used to
  be there, treat it as present-on-demand and REBUILD it rather than
  litigating history.
- One look at what the user can SEE (the comments standard exists for tasks
  and principles with a modal, a pill, API and count bookkeeping) made the
  missing piece obvious by comparison. When a feature feels "removed",
  map its siblings first — the standard IS the spec.
- Fixture tags follow the real write path: `POST /api/notes` takes tags
  ONLY as trailing #hashtags inside the content. A `tags: []` body is
  ignored, which sent a tag-page verification chasing a note that was
  never on that page.

## Session: comments — modal input-only, list on the single page
- The comment modal was redesigned on instruction: it takes text for ONE
  new comment and closes on success; the thread and deletes live only on
  the single item page (`/todo/[id]`, `/notes/[id]`, and the new
  `/principles/[id]`). The pill stays the add entry point everywhere. The
  modal no longer fetches a thread at open — three tabs lose their whole
  comment-cache state (`taskComments`, `commentsByPrinciple`, timeline
  `refreshComments`), which is a net simplification, not a regression.
- "The list lives on the single page" implies the page must EXIST and be
  reachable: principles had neither, so the page was built and the
  principle actions menu got "Open" as its first item. When a rule
  references a destination, check the destination exists before wiring.
- Detail pages need the listed nouns the user names: after this change,
  delete affordances sit per row (`aria-label="Delete comment"`) with the
  danger `ConfirmDialog`, not in the modal.
- The modal header is a LABEL, not data: a "simpler title" means the plain
  action name ("Add comment") — do not carry the item's content into the
  dialog heading. The title prop died with that change; five call sites
  got one line shorter each.
- Verify scripts on a fresh `FERMENTARIO_DATA_DIR` must seed first: the
  empty state renders no list items, no pills, no menus — every locator
  then times out on nothing (and a nonexistent principle id poisons the
  whole run). Seed, then browse.
- A cross-axis `items-start` on a container that becomes
  `max-sm:flex-col` silently stops children from stretching: each child
  shrinks to its content width. Symptom here: short notes rendered the
  note text (and the "bottom-right" pill row) at ~half card width, with
  the pill row landing near the absolute ⋮'s horizontal band — described
  by the user as the add-comments button sitting top-right left of the
  three dots. The fix is one class (`max-sm:w-full` on the inner row).
- Verify responsive layouts with BOTH short and long content: long
  wrapping text fills its column and hides a shrink-to-content bug that
  short text exposes.
- A "top right" complaint can hide a WIDTH bug: the element that looked
  mis-positioned was actually right-aligned inside a too-narrow column.
  Measure the parent's box before moving anything.
- Every card renders TWO count-pill variants (one per breakpoint, one
  hidden by CSS). `.first()` can select the hidden one and time out on
  click — Playwright needs the `:visible` locator
  (`button[aria-label="…"]:visible`) rather than positional picks. A tab
  switcher may also hide section content until its `role="tab"` is
  clicked; verify scripts must drive the visible tab bar.

## Session: Restore every journal table (task 034)
- Export streams the WHOLE database file, so every table is already in a backup.
  Restore must mirror that set. Copying only notes, tags, vectors, recaps and
  asks silently left To-Do groups/items, principles, comments and tag colors
  behind. The mismatch was invisible because the restore "succeeded".
- Copy parents before children and rely on `foreign_keys = ON` for cascades:
  notes own tags/vectors/comments, todo_items own tags/task comments,
  principles own tags/comments. `notes_fts` has no foreign key, so delete and
  rebuild it explicitly.
- Old exports may lack later tables or columns. Inspect the uploaded connection
  with `PRAGMA table_info` and select literal defaults (`0`, `''`) for missing
  columns. Copy a table only when the upload has it; leave live sections
  untouched when the backup cannot represent them.
- A golden result of 403 for `POST /api/import` means the restore path was never
  tested. adapter-node defaults the request origin to `https` when `ORIGIN` is
  unset, so the plain-HTTP smoke test failed CSRF. Set `ORIGIN` to the test base
  and assert the phases plus the restored rows, not only the status.
- Tag colors cache their first fetch in a module-level promise. After a restore
  replaces `tag_colors`, call `reload()`; otherwise the new colors stay hidden
  until a full page reload.
- adapter-node's default `BODY_SIZE_LIMIT` is 512 KB. A real 1.2 MB backup was
  rejected before the import route ran. `scripts/start.mjs` sets 110 MB before
  loading the build; the route still enforces its own 100 MB check. Test the
  restore with a database larger than 512 KB, not only the small fixture.

## Session: Heatmap reverse chronological order
- Reversing only the columns leaves time running forwards inside each column and
  puts month labels at the right edge of their blocks. Reverse the flat day list
  before packing it seven per column, so time runs newest-to-oldest both across
  and down. The short final column stays at the bottom right.

## Session: Global navigation loader
- `navigating` is the only common signal for a route change in flight; a direct
  `goto()` from a card has no callback shared with the other links. One
  `NavigationLoader` in the root layout covers notes, tasks, principles and all
  other client-side routes.
- Delay the pill by ~120 ms so instant navigations do not flash. Keep the
  full-screen backdrop interactive: `pointer-events-none` lets clicks reach
  the composer and other controls below the blurred loading state.
- Changing `node_modules` while the dev server runs can leave SvelteKit's
  module-level `app` undefined; every `goto()` then throws on `app.hash`.
  Restart the server instead of patching the call sites.

## Session: Global loader for data waits
- One `loading.pending` counter in `$lib/loading.svelte.ts` feeds the same
  `NavigationLoader` as route changes. Use `loading.track()` on the fetch of
  each user-triggered load or mutation; nested entries are safe because the
  pill hides only when the counter reaches zero.
- Track the wait, not the work: skip quiet calls such as tag-color loading,
  summary refresh, model polling, `pager.sync()`, diagnostics probes and
  fire-and-forget status writes. Tracking them makes the pill flash while the
  user is not waiting.
- Do not wrap an entire multi-fetch function with one entry unless it can be
  done without touching error paths; separate tracked fetches keep the counter
  above zero through the short gaps between sequential requests.
- `rg` skips `node_modules` by default, so a dependency search can wrongly look
  empty. Use `rg -uu` when checking whether an unfamiliar function comes from a
  package.
- No Svelte code runs before hydration, so the pre-hydration pill must live in
  `app.html`. Keep it outside the app tree and remove it from
  `NavigationLoader`, the component that owns the live pill, so there is no gap
  between the two indicators.
- The 120 ms anti-flash delay hid the initial load on a fast local API: the pill
  never appeared. Show the first tracked wait at once and keep the delay only
  for later waits.
- A reactive counter mutated synchronously inside `$effect` makes the effect
  depend on that counter and retrigger itself: `effect_update_depth_exceeded`.
  Hydration aborted, `NavigationLoader` never mounted, and the static
  `#boot-loader` stayed on screen blocking the whole page. Update the counter
  inside `untrack()`; readers such as `NavigationLoader` still react normally.
- Chromium 152 DevTools throws `reportAllChanges` / `startTime` errors on soft
  navigations from its embedded `web-vitals` copy. The stack has only anonymous
  `VM*` frames. It is a DevTools bug (fixed in Chrome 153), not app code: close
  DevTools or disable `chrome://flags/#soft-navigation-heuristics` to stop it.

## Session: Action feedback, toasts and dictation
- `CommentModal` had a `saving` flag but the button text never changed, so a
  comment POST looked dead. Show `Saving…`, toast on success and an inline error
  on failure; the open modal is the right place for the failure message, so
  callers should only return `false`, never duplicate the error.
- Home, the tag page and all three detail pages each had their own error pill.
  Replace them with one `$lib/toast.svelte` store and a single `<Toasts />` in
  the root layout. Fire toasts only for final action results, not for progress.
- Never assign a prop inside the child. `end: () => { listening = false }` in
  Composer only changed the local prop; after an automatic speech end the
  parent still thought dictation was active. Call `onListen(false)` in `end`,
  `error` and the unmount cleanup.
- A mic that only turns rose is too subtle. Active dictation needs three
  signals: changed icon (`Square` in a filled rose button), motion (pulsing
  ring/dot, disabled under reduced motion) and a text label ("Listening…").
- The timeline hour is a link to `/notes/[id]`; use an `<a href>` so middle
  click and no-JS behavior work. Skip the link while the note is pending.
- Single-item pages show the item's own content in `font-semibold`; comments
  stay normal weight so the page subject is obvious.

## Session: Dark mode
- Tailwind v4 needs `@custom-variant dark (&:where(.dark, .dark *));`. The
  `dark` class on `<html>` must be set by an inline script in `app.html` before
  the first paint; doing it only after hydration flashes the light page.
- Persist the choice as one more key in `fermentario.config`. `saveConfig`
  merges partials, so changing language or width must not drop the theme.
- An automated class rewrite missed color utilities that carry opacity:
  `bg-white/95` stayed white in dark mode while body text turned near-white.
  The composer and inputs looked empty. Grep explicitly for `bg-white/`, and
  test inputs and textareas in dark mode, not only cards and headings.
- Use `bg-stone-700` for primary buttons in dark mode, not `stone-800`. On
  `stone-900` modal panels a `stone-800` button looks disabled; `stone-700`
  keeps the action visible while `text-white` stays legible.
- The loading backdrop is glassy and blocks pointer input while visible. The
  blur and tint show that work is in progress; they must not become a
  click-through layer over the page.
- Verify dark mode with a real browser screenshot, not only by checking that
  `dark:` classes exist in the built CSS. The missed composer class built fine.
- A full-screen note editor, modals and the fixed bottom bar are separate
  surfaces. Check each one: a transparent textarea inherits the body text color,
  so its parent bar must also have a dark background.

## Session: Full-screen text dialogs
- Long note and comment drafts need a full-screen option on mobile. Put the
  toggle in the dialog header, left of Close, with `Maximize2` / `Minimize2`,
  `aria-pressed`, and a label that changes to "Exit full screen".
- Expanded, use `h-dvh` plus `max-w-full rounded-none` on the panel so it
  covers the viewport. Keep the writing column readable on desktop with an inner
  `mx-auto max-w-2xl` wrapper; do not stretch text across the whole monitor.
- A growing textarea needs a flex column on every ancestor: panel, inner wrapper
  and form get `min-h-0`, and the textarea gets `flex-1`. Without `min-h-0` the
  textarea keeps its intrinsic height and pushes the actions off screen.
- Keep the textarea in the same DOM branch when toggling. Reusing the element
  preserves the draft, the cursor and the scroll position; collapsing returns
  to the original `max-w-md` / `max-w-sm` panel.
- `Escape` must collapse the expanded panel before it closes the dialog, so a
  long draft does not vanish on the first key press.
- Animate the expansion with CSS, not by remounting the panel: transition
  `height`, `max-width` and `border-radius`, and animate the backdrop padding
  from `p-4` to `p-0`. Use `max-w-full`, never `max-w-none`: `none` cannot
  interpolate, so the width would snap. Add `[interpolate-size:allow-keywords]`
  to animate `height` between `auto` and `dvh`. Add
  `motion-reduce:transition-none`.
- Give the transition 200 ms and `ease-out`. A longer expansion feels sluggish;
  a shorter one looks like a snap. Test the panel rectangle at 0, 100 and 200 ms,
  not only the end states.

## Session: Editing comments
- Comments were read-only by design. Editing needs a `PATCH` route on each
  existing `[commentId]` endpoint, a DB update scoped by both parent id and
  comment id, and the same edit affordance on every surface that lists
  comments (notes, tasks, principles). Do not add editing to only one detail
  page.
- Reuse `CommentModal` for edit instead of a second dialog: pass `initial`,
  `title`, `placeholder`, `submitLabel` and `successMessage`. The add call
  sites use the same `onSubmit` prop, so there is one submit path.
- Keep `created_at` unchanged on edit. The comment timeline sorts by that
  field; rewriting it would move an edited comment to the bottom.
- The three detail pages repeated the same comment-row markup. A shared
  `CommentItem` keeps the date, pencil, delete and dark styles identical and
  makes the edit affordance impossible to miss on a later surface.

## Session: Done-task history
- Completed tasks need a cursor on `(done_at, id)`, not `updated_at` or
  `created_at`. Editing a done task changes `updated_at`; completing it stamps
  `done_at`, and that is the order the history promises.
- An IntersectionObserver sentinel fires only when the intersection changes.
  Append a page while the sentinel is still visible and a one-shot observer
  goes quiet. Reconnect the observer after `loadingMore` returns to false so a
  short first page keeps filling the viewport.
- The sentinel is invisible (`h-1`), so the observer preloads with a
  `rootMargin` before the literal bottom of the page. Without margin the user
  sees the list stop before the next request starts.
- Confirmation belongs only on the open → done transition. Unmarking restores
  an open task and does not need a dialog; confirming both directions makes
  routine cleanup noisy.

## Session: Animated note folds
- CSS `line-clamp` cannot animate between one line and full content. Keep the
  content unclamped during the height transition and apply the clamp again only
  after the collapse transition ends.
- Capture the wrapper height before changing state. Set the starting
  `max-height`, wait for `tick()`, force a layout read, then set the target
  height so the browser starts the transition.
- Clear the temporary `max-height` and unclamped flag on `transitionend`. With
  reduced motion, skip the transition and clear them immediately; otherwise the
  stale `max-height` can survive.

## Session: mobile note fold — WebKit does not clamp a button
- The note text is a `<button>` with `line-clamp-1`. WebKit 26 applies the
  clamp classes but keeps the button's full layout height (220 px at 390×844);
  Blink clamps the same button to 21 px. The animated fold's cleanup removed
  the temporary `max-height` and relied on the clamp, so the note contracted
  and then jumped back to full height. One tap produced one click; the state
  and localStorage were correct. The layout was wrong.
- Put the clamp on an inner `<span>` inside the button. The span clamps to
  20 px in WebKit and 21 px in Chromium. Keep the button for click/keyboard
  semantics and `aria-expanded`.
- Do not put `line-clamp-1` and `block` on the same element: Tailwind's `.block`
  can override `display: -webkit-box` and the clamp silently stops working.
- Chrome mobile emulation passed and hid this bug. Reproduce WebKit/CSS
  failures in Playwright WebKit; the engine, not the viewport, was the variable.

## Session: Per-user journals and onboarding
- A database opened at module load cannot support "no journal". Move the open
  behind a lazy `getJournal()` and keep the old named query exports as thin
  delegates, otherwise every API route has to be rewritten at the same time.
- Store journal metadata in a separate `registry.db`. Do not treat the folder
  name as state: the path is relative to `data/`, must be checked for `..`, and
  the active id belongs in one place.
- Copy a live SQLite database with `VACUUM INTO`, not `copyFile`. In WAL mode the
  newest rows can still be in `-wal`; `VACUUM INTO` writes one consistent file.
  Use the same operation for the pre-migration backup.
- Import the old file into a new path, validate it, and only then register and
  activate it. Delete the old file last. If any step fails, remove the new
  directory and leave the source untouched; `/journal-error` is safer than
  onboarding over data.
- Do not redirect a missing or broken active journal to `/welcome`. The error
  screen has retry and restore; the welcome screen has create, which could hide
  the user's existing file.
- Track migrations per journal in `schema_migrations`. Version 1 is the full
  baseline, including the column checks and backfills from the old startup code.
  `PRAGMA user_version` is a compatibility hint, not the history.
- Each migration and its tracking row must commit together. A backup must be
  written before the first pending migration, not after a failed one.
- The migration runner is also a CLI. Node's strip-only TypeScript loader does
  not support constructor parameter properties, so write the explicit fields.
  Relative TypeScript imports need the `.ts` extension for Node; the Svelte
  build still handles them.
- `ReadableStream` SSE routes keep running after the client disconnects. Put
  temp-file cleanup and the onboarding lock release in `finally`, and guard
  `controller.enqueue`/`close` with try/catch.
- Test first boot with a throwaway data directory. The web smoke fixture is
  deliberately pre-migration; asserting that `fermentario.db` is gone after the
  first request catches a silent fallback to the old path.

## Session: Restore validation + hidden weekly recap
- An always-enabled "Restore…" button plus a post-click inline error reads as
  "restore runs with no file". Track the chosen `File` in `$state` from the
  input's `onchange`, validate the extension and an empty file there, and
  `disabled={!selected}` the button. `accept=` is a picker hint, not validation.
- `runRestore()` called `refreshSummaryAnswer(true, null, true)`. The first
  `true` forced `rf=1` (a full recap regeneration even though the import already
  copied `weekly_recaps`); the last `true` set `summaryLoading`, which shows
  "Building your weekly recap…" in the timeline and re-opens the hidden weekly
  card via `dismissed = false`. Refresh silently with `(false, null, false)` and
  clear `week`/`dismissed` before the import.
- A summary request can outlive the journal it started on. `resetSummaryCache()`
  alone is not enough: the in-flight task still reaches `saveWeeklyRecap()` and
  writes the old recap into the restored rows. Guard the write with the
  `getSummaryEpoch()` captured at request start, the same pattern as `rag.ts`
  and `tags.ts`.
- Guard the client too: bump a summary epoch and drop responses from before the
  restore, or an old recap lands in `week` after the new data is loaded.

## Session: Inline edit on the single note page
- Task 032 asked for "inline edit" but the page reused `EditNoteDialog`, so the
  note text stayed bold behind a backdrop. Edit now swaps the `<p>` for a
  textarea in the same card; Save/Cancel sit below it. Keep `EditNoteDialog` for
  the timeline.
- Prefill the video field with `youTubeWatchUrl(note.video)`, not the stored id.
  The dialog's `unchanged` check already compared the URL form, so the id made a
  no-op save look dirty.
- An inline editor needs a controlled textarea plus a mount action: focus, put
  the caret at the end, and set `height = scrollHeight`. Autosize again on every
  input; `max-h-[50dvh]` turns a long note into an inner scroll instead of a
  page jump.
- Hide the ⋮ button, tags and the video pill while editing. They act on the
  stored note and would compete with the fields.

## Session: Global search palette
- `Cmd/Ctrl+K` is free: the home page's `handleViewShortcut` returns for any
  Cmd/Ctrl chord without Shift, so the global handler can claim it. Keep the
  `isComposing` guard; the composer and the palette input both accept IME text.
- Mount the palette in the root layout, not the home page. The shortcut must
  work on note, task and principle detail pages, while the pill stays in the
  home header. One `<svelte:window>` handler in the layout owns the shortcut.
- A `placeholder` attribute cannot render the `Kbd` component. Put the shortcut
  chip at the right edge of the field and keep `aria-keyshortcuts` on the pill.
  `Kbd` is `hidden sm:inline-flex`, so hide the pill label on phones too or the
  header wraps.
- Search notes, tasks and principles with one `LIKE ... ESCAPE '!'` model
  instead of `notes_fts`. The other two tables have no FTS, and FTS ignores
  tokens shorter than three characters, so a mixed model would change behaviour
  per kind. Escape `!`, `%` and `_` in the user text; otherwise they act as
  wildcards. The FTS index stays for RAG.
- The palette's open/close effect resets the query, moves focus to the input and
  restores the previous focus on close. An effect that fetches must abort its
  `AbortController` in the cleanup, or a slow response from the previous query
  can land after the user changed the text.
- Keep search ranking memory small and local: store only a normalized query and
  the opened note ID, cap the list, and never copy result text into the database.

## Session: Tag cloud index
- Count tags from the three membership tables, never from `tag_colors`. A color
  outlives its items, so using the registry as a source would show orphan tags.
- `/tags` and `/tags/[tag]` coexist: SvelteKit picks the exact static page for
  `/tags` and the dynamic page for a tag. No route conflict.
- Do not add `/api/tags/cloud`: a real tag named `cloud` would collide with the
  color `PUT /api/tags/[tag]` route. Use `/api/tag-cloud`.
- Do not scale tag-cloud pills by use count. The user wants frequency to change
  order only: sort `count DESC, tag ASC`, keep one pill size, and let the count
  badge carry the exact number. `$lib/tag-cloud.ts` now holds only the
  `TagCount` type.
- Do not hardcode the tag-detail back link to `/`. A tag detail opens both from
  `/tags` and from tag chips on notes, to-dos and principles. Use
  `history.back()`, with `/tags` as the no-history fallback. The fixed link sent
  the tag-cloud path back to notes.
- `ConfirmDialog` has three tones: danger, success, and neutral. Completion uses
  success green because it is a positive state change; moves stay neutral, and
  deletion stays danger.

## Session: Note edit keeps tags
- A note's trailing hashtags live in `note_tags`, not `note.content`. `PATCH
  /api/notes/[id]` clears and re-parses those tags from the submitted text, so
  any note editor that sends the bare body back drops them. The single note
  editor and the timeline dialog now prefill
  `withTrailingHashtags(note.content, note.tags)`, the same pattern
  `TodoTab.openEdit()` uses. Compare the "unchanged" state against that
  reconstructed text, not against `note.content`, or Save stays enabled.
- Do not append a multi-word tag as `#short phrase`: the parser stores
  `phrase` and leaves `short` in the body. `withTrailingHashtags()` appends
  nothing when any tag fails the one-token grammar.
- The inline editor's empty check must use
  `splitTrailingHashtags(text).content`, otherwise a textarea holding only
  `#tags` passes the check and the API rejects it as an empty note.

## Session: Principles date + add shortcut
- Principles already carried `created_at`; the list simply never rendered it.
  Show it under the text with a `<time>` element (`dayLocale(lang)`), and keep
  the full timestamp in `title`. The detail page already showed the full date.
- Reuse the To-Do Add shortcut (`⌘⇧A` / `Ctrl+Shift+A`) on the Principles Add
  button. Keep the same guards: fine pointer, no editable target, no open
  modal, no composing. Add the `Kbd` to the button and `aria-keyshortcuts`;
  the hint is `hidden sm:inline-flex`.
- Reset the video draft when opening the add modal, not only the text.

## Session: Modal backdrop blur
- Every modal overlay copies the loading state's `backdrop-blur-md`; keep the
  existing overlay colors and padding. The opaque fullscreen `Composer` has no
  visible backdrop, so it is not part of this rule.
- Apply the blur to the overlay element, not the panel. A `backdrop-filter`
  creates a containing block for fixed descendants, so keep the panel inside the
  overlay's grid/flex layout instead of adding fixed positioning to it.

## Session: Backdated notes
- A note's date is `created_at`; `POST /api/notes` already accepted that field.
  The composer was simply not sending it. `PATCH /api/notes/[id]` and
  `updateNote()` must accept it too, or the edit fields silently do nothing.
  No migration is needed.
- Use a `datetime-local` value and parse it with `new Date(value)`. It is local
  time, not UTC. Clamp a future value to `Date.now()` and set `max` on the
  input; the browser picker must not create future notes. The shared helpers
  live in `src/lib/datetime.ts`.
- Do not prepend a backdated note. Insert by the server order
  (`created_at DESC, id DESC`) with `NotePager.insertSorted`.
- If the chosen date is older than the last loaded note while `hasMore` is
  true, keep it out of the list. Inserting it would leave a gap and create a
  duplicate on the next page. Save it and tell the user to scroll down.
- An edit can move a note too. `NotePager.replaceSorted` removes it from the
  loaded page when it crosses the same boundary, instead of patching in place.
- A `datetime-local` field only carries minutes. When the field is unchanged,
  pass the stored `created_at` through exactly; do not parse the formatted
  value, or an old note loses its seconds on every text-only edit.

## Session: Backdrop blur fallback
- `backdrop-filter` is a progressive enhancement. Detect it with
  `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))`;
  the prefixed form matters for older Safari. Without it, set the filter to
  `none` and raise the scrim opacity so text keeps contrast.
- Tailwind v4 already emits an alpha-hex value before `color-mix()`; do not
  duplicate that fallback. The blur is the effect that needs a CSS-only
  detection block in `app.css` and in the inline boot-loader style in
  `app.html`.
- Target modal scrims with `[role='dialog']`; the loading overlay uses
  `[role='status']` and needs a light fallback, not the dark modal scrim.

## Session: AI tagging removed
- AI tagging had three entry points, and removing only the POST fallback is not
  enough: `GET /api/notes` ran `ensureTags()` over notes missing tags, and
  `PATCH /api/notes/[id]` ran `tagNote()` after every edit without a hashtag.
  The PATCH path is the one that re-created a tag right after the user deleted
  one.
- Tags now come only from trailing hashtags typed by the user. Published notes
  without hashtags stay untagged; editing a note without hashtags clears its
  tags. `src/lib/server/tags.ts`, `notesMissingTags` and the tagger prompts are
  gone. Keep `chat()`: Ask and the weekly summary still need it.
- Keep `ensureIndexed()`: RAG embeddings are separate from tags.

## Session: Comments newest first + foldable like notes
- Comment order is server-side and shared by the task, note and principle
  detail pages. The three `list*Comments` queries in
  `src/lib/platform/journal.ts` used `ORDER BY created_at ASC`; changing
  them to `created_at DESC, id DESC` fixes every surface at once. No
  migration is needed.
- The detail pages keep their own comment array for optimistic updates. If
  the API returns newest first, a new comment must be prepended
  (`[d.comment, ...comments]`), not appended, or it appears at the bottom
  until the next reload.
- Comments reuse the note fold rules in the shared `CommentItem`: only text
  taller than 1.5 line heights gets a toggle, `scrollHeight` still reports
  the full height while `line-clamp-1` hides it, and the collapse animation
  must keep the text unclamped until the max-height transition ends.
- Long comments start collapsed, unlike notes. Persist the ids that are
  expanded (`ferm:expanded-comments`), not the collapsed ones: the default
  would otherwise rewrite storage for every long comment on every visit.
- Do not invent a Show more/Show less control when the app already has a
  tap-to-fold standard. The first attempt did that and the user rejected it:
  the comment text itself is the click target, like notes, with no visible
  control or button chrome. The button element is only the accessible hit
  area; it must look exactly like plain text. Comment text is `text-xs`
  (12px).

## Session: Pinned comments
- Pinning needs a real column, not client state: migration 2 adds
  `pinned INTEGER NOT NULL DEFAULT 0` to `task_comments`, `note_comments`
  and `principle_comments`. The baseline schema stays frozen, as the
  migration rules require.
- The same comment types exist twice (`src/lib/types.ts` and
  `src/lib/platform/journal.ts`). Add `pinned` to both or the API and the
  pages disagree about the shape.
- SQLite returns `pinned` as 0/1. Casting rows straight to a type with
  `pinned: boolean` type-checks and lies at runtime; map the row with
  `rowToComment` instead.
- Order is `pinned DESC, created_at DESC, id DESC`. The client has the same
  rule in `sortComments` (`src/lib/comments.ts`), because adding a comment to
  a list that already has pinned ones cannot use a blind prepend.
- The comment PATCH is partial: `{ content? }`, `{ pinned? }` or both. When
  the request carries only `pinned`, keep the stored content; when it carries
  only `content`, keep the stored pin. Reject an empty patch.
- Restore must copy `pinned` too, with `column(..., 'pinned', '0')`, or every
  restored comment silently unpins.
- `scripts/web-smoke.mjs` asserts the active journal's `schema_version`.
  Bump that literal with every new migration, or the smoke test fails before
  it exercises anything.

## Session: Comment copy
- Clipboard copy belongs in the shared `CommentItem`, not in the three detail
  pages. One button then serves task, note and principle comments.
- Match the existing note action feedback: success swaps the icon to a green
  check with a `Comment copied` label for 1.5 s. Do not add a success toast;
  a toast on every copy is noise. A missing clipboard API, common on plain
  HTTP origins, still gets the note-detail toast
  (`Could not copy — clipboard unavailable.`).
- Copy the raw `content`, not the rendered markup or the date, so pasted text
  is identical to the stored comment.

## Session: Note links + holdings carousel
- `[[id]]` links need no migration: parse outgoing ids from content at read
  time and batch the labels in `withTags`, the same way tags and comment
  counts already batch. Self-links are filtered; unknown ids render muted.
- The finder must not fight the composer: same-node Svelte `onkeydown`
  handlers run before a component's own `addEventListener`, so plain-Enter
  submit would fire before the pick. Call the finder's `handleKey` as the
  first line of the composer's handler; the pick then closes the finder and
  the submit never runs. Ancestor handlers (dialog Escape) are safe behind
  `stopPropagation` at the textarea target.
- A pick writes through the real `input` event (`el.value` + dispatched
  `input`), not around the parent state. The controlled `value`/`oninput`
  flow stays the single path, so drafts, autosize and save logic see the id.
- Principle links reuse the whole mechanism: `[[id]]` resolves notes first,
  then principles, with the destination in the pill href. Principle surfaces
  render pills through a links-only pass (no markdown), and card-embedded
  pills stop at the anchor — the tap handler bails on `closest('a')` so a
  pill tap never folds the note or opens the edit dialog.
- Holdings add/edit lives in a global modal (comment-modal standard), not in
  the strip. One shared form, opened with an initial value; the carousel only
  refreshes on success, so cards never resize around a form.
- The Holding stats modal is read-only over the existing summary (per-category
  USD, shares, goals, drift, per-asset rows) — no new endpoint. Its `Stats`
  entry point sits next to refresh on the totals card; goal editing stays
  behind tapping the total itself, so the two never fight for the same tap.
- One health rule, two surfaces: `bandFor(actual, goal)` (green ≤ 2 points,
  yellow ≤ 5, red beyond) drives both the dot on every holding card and the
  bars in Holding stats. The dot describes the card's *category*, never the
  holding's price, and individual holdings have no goal of their own. Compute
  the band once per surface from the same helper or the two drift apart.
- The totals card carries only the total, BRL/UYU, as-of/stale, refresh and
  `Stats`. Off-goal detail belongs in the modal; repeating the drift lines on
  the card duplicated the modal and crowded the smallest box.
- Adding the same cash row twice silently doubles that balance. Re-read the
  holdings list before an "add" and after any batch that touches data; the
  cards look identical, so only the list (or a total that jumped by the
  balance) shows the duplicate.
- `holdings.price_updated_at` (migration 6) means "the price was written",
  not "the row changed". Create, a manual price edit and every quote refresh
  write it; editing the amount or bank leaves it alone, so the modal cannot
  claim a fresh quote. A changed ticker or category writes `NULL` and resets
  it to 0: the old quote belongs to another asset, and auto mode is re-armed.
  The stock refresh gate reads it too, so an amount edit no longer delays the
  next quote fetch. Migration 6 backfills it from `updated_at`; restore falls
  back to `updated_at` for older backups.
- The holding modal used to pre-fill the cached price and send it back on
  save. The API read that as a hand edit, cleared `price_auto`, and the daily
  refresh skipped the row forever. Fix: the modal has no price field and the
  client never sends `price`; after a create or a ticker/category change the
  page runs `refreshHoldings(true)` (quiet, non-forced), so a new quote
  arrives immediately without bypassing the cache or showing a toast. Home
  open asks the same way once per session for any non-cash auto quote; the
  server's day-old gate keeps that to one request and no network when fresh.
- The stats gap amount is one derivation: `(goal − actual) / 100 × totalUsd`.
  Show the absolute value as `Need` when under and `Trim` when over, then
  multiply by `displayTotals.BRL / totalUsd` and `displayTotals.UYU / totalUsd`
  for the other two lines. Do not keep a second copy of the rates.
- Collapsing the strip uses `slide` with `motionMs(180)`, the same duration
  pattern as the to-do groups; the chevron rotates instead of swapping icons.
  The `{#if}` still owns the mount, so the out transition runs before removal.
- Holdings math lives server-side (`getHoldingsSummary`): one rule for the
  page, the API and the smoke test. Fiat converts through `fx_rates`,
  missing rates fall back to 1 and mark the summary stale, never an error.
- The rates refresh is best-effort by design: it skips the network when no
  non-USD holding exists or rates are younger than a day, and the route
  answers cached values plus the error instead of a 502. The smoke test
  stays offline and asserts the fallback math; refresh is verified manually.
- A manual price edit clears `price_auto` so the BTC auto-price never
  overwrites a hand-set price; clearing the price re-arms auto mode.
- Never ask the price of BTC: the form hides the price field for BTC
  tickers, home auto-refreshes while the cached rate is older than a day,
  and the cache lives in `fx_rates`. Amount fields must accept the comma
  decimal separator (`0,1` on Spanish pads) — normalize to a dot before
  `Number()`, or the form rejects valid input with a confusing error.
- Equal card sizes need a fixed height, not stretch: `items-stretch` makes
  every slot match the tallest one, so an open edit form stretched the whole
  row. Fixed `h-44` display surfaces plus naturally-sized forms keep siblings
  still; the form slot alone grows.
- The add form must render where it was opened. One shared form with a slot
  flag (`btc`/`end`) beats two forms; Cancel and save clear the slot, and
  starting an edit clears it too, or a stale form lingers in the wrong box.
- Allocation goals live in their own table with a sum-to-100 rule enforced
  on both sides; drift is computed server-side with a fixed 5-point band so
  the page, the API and the smoke test agree. Category is stored per holding
  (auto from ticker, overridable in the form) — inferring it at read time
  would split the rule across client and server.

## Session: Composer focus scrim
- Track bar focus with `focusin`/`focusout` on the bar container, not
  textarea `blur`. A `blur`-only flag drops the scrim when the user taps
  Save, mic or fullscreen; `focusout` with a `relatedTarget` containment
  check keeps it until focus truly leaves the bar.
- Render the scrim as a sibling below the composer (`z-10` under the bar's
  `z-20`), never inside the bar's own tree. It reuses the loader glass
  (`bg-white/25 backdrop-blur-md dark:bg-stone-950/25`) and the shared
  `BACKDROP_MS` fade, so it honors reduced motion.
- Keep the scrim visual-only (`pointer-events-none`, `aria-hidden`). It must
  not block taps or trap focus; tapping outside blurs the field and hides
  it. Suppress it in fullscreen editor mode, which is already opaque.
- The `app.css` no-blur fallback only covered `role="dialog"` and
  `role="status"`. An `aria-hidden` scrim needs its own fallback entry with
  the loader opacity, or engines without `backdrop-filter` get a nearly
  invisible layer.

## Session: iOS focus zoom
- iOS Safari auto-zooms on focus when the field is under `16px`. The composer
  bar used `text-[15px]`, so focusing it on a phone jumped the viewport.
- Do not fix it with `maximum-scale=1, user-scalable=no`: modern iOS ignores
  it and it harms accessibility. Bump the fields to `16px` (`text-base`)
  instead and keep the viewport zoomable.
- The rule covers every text-taking `input`, `textarea` and `select`:
  composer bar and fullscreen editor, comment modal, note/task/principle
  edit fields, date/time and URL inputs, group fields, search, the summary
  prompt and the model picker. Display text stays at its old size; only the
  controls move to `text-base`. File pickers take no text and stay small.
- New fields regress this easily: the Ask textarea and harness/model selects
  shipped at `text-sm`/`text-xs`, and focusing Ask on iOS zoomed the page.
  The reader's selection and note-edit textareas had the same issue. Check
  every new control against the 16px rule before shipping.

## Session: Buy/sell ledger
- `SqlDb.transaction(fn)` runs `fn` immediately and returns its value. It is
  not a factory: `db.transaction(fn)()` calls the result and fails when the
  callback returns a boolean or a union. Call it once and return its value.
- The ledger and `holdings.amount` are one invariant: the opening row plus
  every buy minus every sell must equal `amount`. The API amount PATCH shifts
  the opening row by the delta instead of adding a synthetic action, so old
  clients cannot break the sum. Adding or selling moves `updated_at` but not
  `price_updated_at`; only a quote or a hand price edit moves the latter.
- A holding action snapshots the quote at record time, and the opening row
  carries the average cost. Never reuse `holdings.price` as cost basis — the
  card and the totals must keep the market quote.
- Delete removes `holding_actions` explicitly before the holding. The foreign
  key cascades too, but restore and tests run with tables in an order where
  the explicit delete makes the intent visible and keeps older backups safe.
- Restore copies `holding_actions` when the backup has them; for older
  backups it seeds one opening row from `holdings.amount`. Do not leave a
  restored holding without an opening row or the next amount edit has nothing
  to shift.
- A backfill cannot derive a price the old schema never stored. Migration 7
  wrote NULL opening prices for every holding, including cash; migration 8
  repairs cash to face value 1, and restore applies the same rule to exports
  made before it. Keep the read-side rule on the row, not only in the form.
- The smoke test creates fresh action ids and timestamps on every run. Put
  both into the `volatile` set from each actions response, or the golden
  differs every time even though the behavior is identical.
- A Svelte 5 `$state(prop)` copy is intentional in a modal that owns its own
  editable snapshot; silence `state_referenced_locally` with a comment
  instead of spreading the prop into a derived value that resets the edits.

## Session: Independent value targets and cash history
- Allocation and absolute goals are two different questions. Keep the
  `category_goals` percent table and its sum-to-100 rule untouched and add
  `category_value_goals(category, amount, currency)`. Replacing the percent
  with an amount, or mixing both into one column, forces the editor to
  suppress one goal whenever the other is set.
- Currency belongs to the category, not the request: BTC targets in USD, FII
  and cash targets in BRL. Letting the client send a currency lets a browser
  turn a real target into a different one on the next save.
- `fx_rates.rate_to_usd` is per USD, so the value in the target currency is
  `usd / rate`. A missing rate must produce `null` progress. The `?? 1`
  fallback used by display totals is not valid here: it silently turns
  R$ 250.000 into US$ 250.000.
- `{@const}` is only allowed as an immediate child of an `{#each}`, `{#if}`
  or `{#await}` block. Put it beside the other consts at the top of the
  block; inside an element it is a compile error.
- For a modal draft seeded from props, read the prop inside a small helper
  function (`seedPct()`, `seedValues()`) and call it in the `$state(...)`
  initializer. Svelte then sees a closure, not a direct local reference, so
  there is no `state_referenced_locally` warning and no need for
  `svelte-ignore`.
- Cash stores `price = 1` because the ledger invariant, the sell guard and
  the face-value rule depend on it. The display layer hides it for cash
  rows; do not remove the value or the total arithmetic.
- `pnpm run test:web:update` runs a build and regenerates the fixture first.
  The resulting golden diff can include older behaviour that was recorded
  before an earlier unrecorded change. Read the whole diff and separate the
  intended change from pre-existing drift before accepting it.
- A running dev server applies pending journal migrations on open, so a
  real journal may already be at the new schema. Check `journals.schema_version`,
  the journal's `user_version` and `data/backups/` before running
  `pnpm run db:migrate:all`; do not migrate twice.

## Session: Heatmap tabs and trade history
- Do not put three quantities on one 12px cell. Notes, buys and sells each
  need an intensity scale; a single grid forces one of them to hide the
  others. Split the page into two tabs instead: one scale per view.
- Intensity must be relative to its own side. Use the busiest buy day for
  the green bands and the busiest sell day for the red bands. A shared
  maximum makes one side look inactive whenever the other side dominates.
- A day with both a buy and a sell needs a split cell. Draw it with
  `linear-gradient(135deg, … 50%, … 50%)` and encode each half's intensity
  as the alpha over the neutral cell background. That reads in both light
  and dark themes; a single inline hex cannot.
- `holding_actions.kind = 'opening'` is the starting balance, not an event.
  Every activity query must filter `kind IN ('buy', 'sell')`, and that filter
  belongs in the count too, or the list header disagrees with the rows.
- Trades are recorded with `Date.now()`. Any heatmap day key derived from
  them is runtime data: add each `trades[].day` to the smoke `volatile` set
  before masking, or the golden fails tomorrow. The same key also masks a
  note written on the same day.
- A second paginated list over `holding_actions` needs its own cursor
  `(created_at, id)` and an explicit `LIMIT n+1`. The per-holding list sorts
  by `rowid`; a cross-holding list should not expose a rowid as a cursor.

## Session: Aligning holding cards
- A `<button>` that stretches to fill its card (via `flex-1`) centres its
  content vertically. That pushed every asset card's label and amount about
  15 px below the totals card, which uses a non-stretched button. Fix: make
  the stretched button `flex flex-col items-stretch`, so its children start
  at the top. Do not add a compensating margin to the totals card.
- `items-stretch` is required. The browser's default button `align-items`
  would otherwise shrink the children and centre them horizontally.
- A fixed card height hides vertical centring bugs: `h-44` kept the labels
  at different heights, then made the row look too tall once the content was
  top-aligned. Size cards from their content and let `items-stretch` equalise
  the row; do not chase the gap with a compensating margin.

## Session: Releasing the composer after publish
- The focus scrim stays while any control in the composer bar has focus,
  including the Save button. Clearing the text does not clear it, so the new
  note stays blurred. Blur the focused bar child and set `focused = false`
  after a submit (`releaseBar()`).
- After saving from the fullscreen editor, close it with `closeWide(false)`.
  The default refocuses the bar, which brings the scrim back over the note.

## Session: Grouping principles + single-line group row
- Principles group from a leading `(name)` in the stored text, using the same
  `splitLeadingSubgroup` as To-Do. No schema change: the prefix stays stored,
  the list view strips it, and every other surface keeps the full line.
- Drag order must stay inside one group. A cross-group drop saves an order
  that neither list shows, because each group renders in stored order.
  Compare subgroups in `endDrag` and move `↑/↓` only between peers.
- The To-Do group pill row had `sm:flex-wrap`, which silently turned the
  carousel off at 640 px and pushed groups onto a second line. A carousel
  needs one direction only; drop the wrap, keep `overflow-x-auto`.
- ASCII patterns do not cover user text. `/^[a-z]/i` does not match `í`:
  case folding only maps ASCII to ASCII. Use Unicode categories with the `u`
  flag (`\p{L}`, `\p{N}`, `\p{M}`) for names and labels. Also allow inner
  spaces in `(group)` names: a single-token rule rejects real titles such as
  `(Política social)`. Capture the parenthetical, then normalize (NFC, trim,
  collapse spaces, lowercase) and validate the result.
- `@lucide/svelte` ships a `bitcoin` icon, but it is a monochrome line glyph.
  A brand mark needs the official artwork: orange `#f7931a` coin with the
  white B. Inline the SVG as a snippet when only one component uses it.

## Session: Groups first, task video, fold snap-back, publish toast
- Groups-first lists need display-order numbers. A stored index (`n: i + 1`)
  reads `2, 3, 1` once groups move above ungrouped items. Build the display
  order (groups in first-appearance order, then ungrouped) and map ids to
  `1…n`; stored order still drives group order and drag.
- Optional task video repeats the note/principle field checklist: `SCHEMA` +
  migration 10, both `TodoItem` types, the row mapper, `create`/`update`
  signatures and SQL, both API routes with `extractYouTubeId` validation
  before any write, the restore copy with a `''` fallback, the smoke schema
  version and a video round-trip, plus the baseline update.
- Fold cleanup must not clear the collapsed cap. Clearing `max-height` in the
  same frame the `line-clamp` paints leaves one unclamped frame: the card
  folds, then flashes back to full height. Keep the one-line `max-height`
  while collapsed; clear it only on expansion. Same rule in `CommentItem`.
- `showToast(text)` defaults to the error tone. Every success message —
  including the existing `Note saved. Scroll down to find it.` paths — must
  pass `'success'` explicitly, or a good result renders red.

## Session: Forced holding refresh skipped fresh FII quotes
- A `force` flag must widen the row selection, not only bypass the early
  return. `refreshRates(true)` still built `stockRows` from
  `price_updated_at < now - 24h`, so a FII quoted hours earlier was skipped;
  fiat and BTC updated, the FII edit modal kept the old timestamp.
- Quote staleness must read `price_updated_at`, not `updated_at`. Changing an
  amount bumps `updated_at`, which made an old quote look fresh in the
  summary.

## Session: Cash card shows every other conversion
- A cash card has only the summary totals, not the fx table. Derive each
  other-currency line as `valueUsd * displayTotals.X / totalUsd`, skip the
  account's own currency, and give each remaining rate its own line. Do not
  pack two conversions into one truncated line: large balances lose the
  second amount.

## Session: One currency formatter
- `Intl` with `style: 'currency'` does not give stable symbols: `es-UY`
  renders UYU as `$`, the same glyph as USD. Own the symbol map and let the
  locale format only the number: `$` + en-US, `R$` + pt-BR, `$U` + es-UY.
- Local copies of `fmtMoney` drift. The cash card and the stats modal
  disagreed on UYU. One `$lib/currency.ts` helper is the rule enforcer;
  call sites pass only the value, currency and decimals.

## Session: Tag suggestions without stealing Enter
- A suggestion menu in a composer where Enter saves must open with no row
  selected. Preselecting the first row turns every plain Enter into a tag
  pick and breaks the save flow. Arrows or a tap opt in; the picking Enter
  is the second one.
- Only offer what the save path stores. Tag suggestions open solely in the
  trailing hashtag run (validated past the caret, not just before it), or a
  prose `#` offers tags the parser would drop. Mid-token carets still count:
  extend the token past the caret before validating.
- The `[[` finder and the `#` finder share a field, so parent key handlers
  must call the tag handler first and return when it consumes the key. Both
  finders also listen on the field itself; picks close the menu, making the
  second call a no-op.

## Session: Holdings auto-refresh clock
- Stamp the clock at refresh start, not on success. A failed auto fetch
  must still push the next tick out, or failures retry every 30 seconds.
- Guard the tick twice: skip while hidden and while a refresh runs.
  Overlapping PUTs race `holdingsRefreshing` and duplicate the stagger cost.
- Any manual refresh (buttons, create, edit, goals) restarts the 5-minute
  clock, or a manual tap is followed by an immediate auto duplicate.

## Session: Stocks section and photo storage
- Brand-new tables ride migrations only, not SCHEMA. Holdings set the
  precedent: migration 3 creates its tables and new journals run every
  migration in order. `export type`/`export interface` cannot live inside
  `createJournal` — modifiers are illegal there. Declare stock types at
  module level, keep only the row mapper and queries inside.
- Store photo bytes as a BLOB with a MIME column, never base64 in the table.
  Base64 is transport-only (`data:` URL to the API). Lists return `hasPhoto`
  plus `updated_at`; bytes load through a photo URL with `?v=<updated_at>`.
- `Response` accepts a `Uint8Array` body directly; set an immutable
  `cache-control` and an etag of `id-updatedAt` so edits bust the cache.
- Fixed section pills must not join the persisted order. `sanitizeSectionOrder`
  drops them and Settings lists only the reorderable five; otherwise a saved
  order with stocks/banks reshuffles on older code.
- Svelte 5 `$effect` tracks reads inside async callbacks too — a timer that
  reads refresh state re-arms on every refresh. Timers belong in `onMount`.

## Session: Stock coverage goal
- Keep goal math next to the list, not in SQL. The tab already loads items
  and the goal, so progress (`remaining / target`) and need-stock-first
  sorting stay client-side; the server keeps its exhaustion order.
- Debounce goal saves and revert on invalid input. A number field fires per
  keystroke; saving each one races PUTs and a mid-typing `18` would persist
  while the user meant `180`.

## Session: Stock registries and field help
- Registries need a normalized key, not a case-sensitive UNIQUE. Store the
  display `name` and a NFC/lowercase `name_key`; `UNIQUE (kind, name_key)`
  makes Colgate/colgate one brand while preserving the first spelling.
- One `stock_registries` table with `kind` is enough for brands and
  categories. The form field is generic; the server ensures the row when the
  item saves, so there is no separate create request or race.
- Info modals nested inside a modal need `z-[60]` and must stop `Escape` at
  the help overlay, or the parent form closes too. The stock form must scroll
  on mobile (`max-h-[calc(100dvh-2rem)] overflow-y-auto`), since the added
  fields exceed a phone screen.
- A goal field in the tab row is cramped on mobile: give it its own full-width
  row with a 16 px input and an info button; on `sm` return it to the right.

## Session: Durable age in calendar units
- Calendar age must borrow days from the target month's predecessor, not
  divide milliseconds by 30 days. `calendarSpan` gives "1 mes y 22 días"
  where fixed 30-day math would say 52 days. Borrow days first, then months,
  then years.
- Localize the unit list and both ends: active items read "Hace …" (es),
  "Owned …" (en), "Tem …" (pt); ended items read "Duró …" / "Lasted …" /
  "Durou …". Same-day needs its own phrase, or the line reads "Hace 0 días".

## Session: Package size, consumable price, principle video
- Package size is display-only. Keep the estimate from packages × days per
  package; derive total grams and grams/day. Never store a second amount that
  can drift from the package count. Loose stock is one package of that size.
- Consumable price is per package, not the total. Derive the stock value and
  the restock cost. The price/currency columns already existed; the consumable
  branch was the only place zeroing them.
- `VideoPill.defaultOpen` is a one-time initial state; Svelte warns on
  `$state(prop)`. Add the state_referenced_locally ignore. The principle page
  opens the click-to-load block without autoplay; the pill still toggles it.

## Session: Stock photo gallery and item view
- Multiple photos need a child table, not repeated BLOBs on the item. The
  legacy `stock_items.photo` is copied into `stock_item_photos` at migration
  15 and stays for old backups and the compatibility URL; new writes only
  touch the gallery.
- The card is one button that opens the read-only view. Do not nest an edit
  button inside it: the view owns Edit and Delete. The edit modal returns to
  the updated view on close.
- The editor sends only new data URLs plus removed photo ids. The server
  validates every image before the item update, caps the gallery at eight,
  and removes only ids belonging to that item.
- A localized age is two parts, not one string: `durableAge` returns the
  neutral status word (`Owned`, `Hace`, `Duró`) and the duration separately.
  `durableAgeText` is gone; render the parts so only the time span gets the
  colour. A zero-length duration (“Today”) stays neutral.
- The stock density switcher is client-only state in `ferm:stocks-view`, like
  the kind tab in `ferm:stocks-tab`. Compact and detailed cards share the same
  item data and open the same view modal; do not add a second source of truth.

## Session: Category amount goals for stocks
- A days goal does not answer "what to buy". Replace it with an amount per
  person per category (`stock_category_goals`, migration 16); the target is
  `people × amount`. The old `stock_goals` row stays for old backups.
- Progress sums package sizes, not days. Normalize units before adding:
  `kg → g` for gram goals, `ml → L` for litre goals. Items with no size or the
  other family are skipped and counted in the header, never silently zeroed.
- Group headers own the goal UI (progress, need, people, note); cards keep
  only days-left estimates. The item view shows the category goal, not a days
  goal.
- `setStockCategoryGoals` replaces the whole set in one transaction and
  resolves categories through the registry, so new names are created and
  duplicate spellings collapse to one goal.

## Session: Remove days and price from consumables
- A leftover model field is not a harmless default. Days-per-package and
  price-per-package survived the category-goal change and still drove card
  estimates and restock math. Remove them from the form, the API validation,
  the cards and the item view in one pass.
- `duration_days`, `price` and `currency` columns stay in the database for old
  backups. The storage layer forces them to empty on consumable writes, so
  old values clear on the next edit instead of drifting.
- Package size is required for consumables: without it the item cannot add to
  its category goal. The form rejects an empty size; items never save as
  skipped-by-accident.

## Session: Nameless consumables and discoverable goals
- `crypto.randomUUID` is secure-context only. On plain LAN addresses it is
  undefined and silently crashes any modal whose draft rows call it. Client
  keys must go through `uniqueKey` (`src/lib/unique.ts`): randomUUID when
  present, else random bytes, else clock + random.
- A consumable with an empty name needs one display title everywhere: name,
  then brand, then category, then "Consumable" (`stockDisplayTitle`). The
  brand is omitted from the subtitle when it already serves as the title.
  The server accepts the empty name; it still requires name, brand or
  category to identify the item. Durables still require a name.
- Goal entry points must be visible without knowing the toolbar: a labelled
  "Category goals" button, a banner when the goal set is empty, and Set
  goal / Edit on every category header.

## Session: Coherent goal and product units
- The goal editor offered only `g`/`L` while products allowed `g`, `kg`,
  `ml`, `L`, so a 900 ml item never counted toward a gram goal. The unit
  sets must match: migration 17 widens the goal CHECK to all four units.
- A CHECK cannot be altered in SQLite; rebuild the table (create, copy,
  drop, rename) inside the migration transaction.
- Conversion stays family-only: mass never counts toward volume. Infer the
  family from the category items and default new goal rows to `g` or `L`,
  but never silently rewrite an existing goal (5,400 g stays until the user
  changes it to ml or L).
- The header must distinguish "no size" from "wrong family"; the two fixes
  differ, so they need separate messages.

## Session: Goals modal unit coercion
- `row.unit === 'L' ? 'L' : 'g'` in the goals modal silently discarded
  `ml` and `kg` before the API call. The API was fine; the client invented a
  smaller unit set. Any unit column must be validated against the full set
  shared with products, not reshaped to a subset.
- When the user reports "nothing updates", check the client validation and
  the network payload before touching the server. The server round-trip
  (PUT then GET) isolated the bug to the modal in one request.

## Session: Buy estimate in the category header
- A progress bar answers "how far", the user also asks "what do I buy". The
  estimate copies the newest counting item: `ceil(need / its package size)`.
  Never invent a package size from the goal unit; a 900 ml bottle can only be
  bought in 900 ml units.
- Use `created_at` to pick the newest item. Display the item's native unit so
  `4 × 900 ml` reads naturally even against an `L` goal.

## Session: Logged consumption
- Manual quantity edits destroy usage history. A `Consume` action logs one
  `stock_item_actions` row and deducts the stock in the same transaction, so
  history and stock total cannot drift.
- The deduction must use the item's package size as the conversion anchor:
  `amount / package size`, clamped at zero. Recording the requested amount
  separately keeps partial quantities honest (`0.5` packages after using
  half of one).
- Restrict consume units to the item's family on the server. A gram item
  accepting litres would silently misstate the stock.
- Restore clears actions before items (foreign key) and copies them when the
  backup has the table; older backups restore without history.

## Session: One stock status card
- Status belongs in one card, items below. Repeating a progress header above
  every item list made the page a stack of boxes; one summary card with a
  divided line per category reads as a dashboard.
- Keep the banner logic honest: with a "No goal" row and **Set goal** in the
  summary, a separate empty-goals banner is redundant. The empty state (no
  items at all) still links to the goals modal.

## Session: Per-category goal modal
- A "Set goal" button on a category must not open the full goal list. Pass the
  category into the modal, seed one row, and hide the category picker plus
  add/remove. The global "Category goals" button keeps the full editor.
- The goals endpoint replaces the whole set. A scoped save must merge the one
  edited goal into the existing list before sending, or it deletes every
  other category goal.

## Session: Actual trade price in the holdings ledger
- A ledger that always snapshots the market quote is not a ledger. The buy/sell
  form now submits `price`, defaulted to the quote but editable; the server
  falls back to the holding price only when the field is omitted.
- The quote stays separate from the trade price: `holdings.price` remains the
  market value source, `holding_actions.price` is the actual trade. Never
  overwrite the quote with a transaction price.
- Cash is face value: ignore a passed price and store 1.

## Session: Daily value history for holdings
- One snapshot per holding per day plus one portfolio total per day. The
  upsert keeps the last value fetched for the day; do not insert per refresh.
- Value depends on both quote and quantity, so snapshot after every price
  write and every buy/sell. A refresh also snapshots when it returns from
  cache, or a new day would have no point until a real network call.
- `previous_value` is read from the last history row before the upsert. That
  makes the card delta "since the last snapshot" without a second table.
- The portfolio total is USD because the header and totals card use USD;
  per-holding history keeps native currency and USD.

## Session: Persistent holding trend icons
- The trend must survive a refresh that leaves the value unchanged. Reading
  the immediately previous snapshot and overwriting `previous_value` made a
  second same-value refresh collapse the delta to 0 and hide the icon.
- Keep the last **different** value as the baseline. If the new value equals
  it, leave `previous_value` alone; if it differs, move the baseline to the
  old value. First snapshot seeds the baseline with itself (0.0%).
- Always render the indicator, including cash, with a neutral minus at 0.0%.
  Never hide it by a percentage threshold.

## Session: Category groups and collapsible stock status
- Groups are labels on `stock_registries.parent`, assigned only in the item
  form. Do not add a second groups editor: the form is the edit surface.
  Suggestions come from the distinct parents.
- The status collapse uses the same motion as Holdings: `slide` with
  `motionMs(180)`, chevron rotation over 200 ms, and
  `motion-reduce:transition-none`. The state persists in localStorage.
- Group blocks are toggles in both the status card and the item lists; they
  share `ferm:stocks-groups-collapsed` and the standard slide/chevron motion.

## Session: One category modal
- The hierarchy is Group → Category → Item. Group is a category property;
  items only choose a category. Do not put a group field in the item form.
- `StockCategoryModal` edits one category: read-only name, group, optional
  goal. An empty amount deletes the goal but keeps the category and group.
  Every category row has Edit, including categories with no goal.
- `PUT /api/stocks/categories` updates `stock_registries.parent` and
  upserts/deletes `stock_category_goals` in one transaction.
- The full goals editor stays for the empty state only; the category rows use
  the single category modal.

## Session: Day-over-day deltas and group deletion
- The holding trend is current day vs previous day, never same-day snapshot
  vs same-day snapshot. Same-day fetches upsert today's row only. First day
  seeds the baseline with today's value and shows 0.0%.
- Never render `-0.0%`: round to one decimal and treat magnitudes below 0.05
  as zero, with the neutral `Minus`.
- Groups have no registry table. Deleting a suggestion clears
  `stock_registries.parent` for every category using it; the categories and
  items stay. The `StockRegistryField` optional `onDeleteOption` adds the `×`
  only where a deletion callback is passed.

## Session: Simple shopping list
- The shopping scope must not reuse the detailed stock report. A supermarket
  list needs one checkbox line per purchase: `N × size item · category`.
  Remove stock/target, progress, people, notes, expiration and brand columns.
- No package estimate falls back to the missing amount plus category. Empty
  list prints "Nothing to buy."
- Smoke asserts the shopping HTML has checkboxes and no stock-report headers;
  `scope=all` stays the detailed report.

## Session: Shopping extras and task edit reuse
- Manual shopping extras are current-only rows in `shopping_extras`. Deleting
  a row leaves no history; restore clears and copies the current rows. The
  shopping POST uses a normal form and 303 redirect so it works without
  JavaScript, and the CSP needs `form-action 'self'`.
- Smoke form POSTs need `origin: base` in the headers, or SvelteKit answers
  403 before the route runs.
- The task editor is one component, `TaskEditModal`, shared by `TodoTab` and
  `/todo/[id]`. The row's `⋮` menu opens it; a click on the task title
  navigates to the detail page instead. Do not keep a second copy of the edit
  markup in either surface.

## Session: To-Do back navigation
- `TodoTab` defaulted to In progress on every mount, so Back from `/todo/[id]`
  always lost the group the task came from. Remember the subview in
  `sessionStorage` (`fermentario.todoView` = `progress` or `group:<id>`) and
  restore it after `loadGroups`.
- Task links carry `?from=progress|group:<id>`. The detail Back button writes
  that value and goes to `/`; without `from` it keeps `history.back()` for tags
  and other entry points. Validate `from` in the loader, and fall back to In
  progress when the remembered group no longer exists.

## Session: Intraday B3 quotes
- Fundamentus only returns the regular-session close (`Data últ cot` can stay
  on the previous day through the next morning). Snapshotting that value twice
  produces a truthful but useless `0.0%` for FIIs while BTC moves.
- Use Google Finance for B3 first. Its page embeds the main quote as
  `["TICKER","BVMF"],"Name",0,"BRL",[price,change,pct,…],null,previousClose,…`
  and updates intraday. Keep Fundamentus as the fallback; never remove it.
- Do not change the snapshot logic for this. Refresh today's row with the
  fresh price; the previous day's row stays the baseline. GGRC11 really can
  be flat, so `0.0%` is valid when Google reports no move.

## Session: Swing-trading panel
- Orders are raw events; positions, sale profits and the monthly panel all
  derive by replaying the diary. A sale must equal the full open quantity
  (400 otherwise) and only the latest order of a venue can be deleted, so
  earlier rows never lose their meaning as cost basis.
- B3 defaults (0.03% fees both ways, 0.005% dedo-duro on sales, R$20k monthly
  limit, no fixed fee) come from the user's spreadsheet and stay editable in
  Venue rules. New orders use the edited rules; past orders keep theirs.
- One shared B3 quote path serves Holdings and Trading: Google Finance first,
  Fundamentus fallback. Every attempt (google, fundamentus, yahoo, coinbase)
  lands in `quote_fetch_log`, capped at 500 rows. The Quote debug button
  lives inside the config modals (holdings goals, venue rules), never on a
  card footer. Smoke registers runtime ids and `created_at` values as
  volatile, or the golden diffs on every run.

## Session: Strip visibility and debug home
- A strip that hides when empty looks broken once a position exists elsewhere.
  Render the Trading header whenever data has loaded, with an empty state that
  navigates to the panel. Loading (`null`) still renders nothing.
- Same-SPA views never remount the home page: the strip must reload on a
  `trading:changed` window event (dispatched on every diary and target
  write), on a 60-second interval, and on `visibilitychange`. Mount-only
  loading goes stale the moment the user records an order.
- There is exactly one quote-debug entry point: Settings → Database, next to
  Diagnostics. Never scatter it across card footers or per-panel modals.

## Session: Ticker universe and day-trade rule
- The B3 ticker list lives in `b3_tickers` (seeded liquid names, custom rows
  for the future admin), read through a 24-hour in-memory cache. The picker
  is a shortcut, never a restriction: free text still saves. SELL mode ranks
  open tickers first.
- A position carries `since` (earliest open buy) and `sameDay`. Past target
  plus same-day opens render a soft red `daytrade` pill, never green `sell`.
  Check seed lists against the test that reads them: VALE3 was missing and
  the smoke caught it.
- Trading section order is positions, monthly panel, diary: the exemption
  status must not sit below a long order list.

## Session: Position age
- Diary lines show the exact date plus a bare duration (`12 Nov · 7 days`)
  with no verb; position cards show the localized open age (`aberta há 3
  dias`). Never wrap a localized duration in a hardcoded English verb —
  `bought hace 7 h` is how that bug reads. `shortDuration` (bare) and
  `openAge` (fully phrased per language) live in `src/lib/age.ts`.
- `lang` prop values are `$derived`, never plain consts: svelte-check warns
  `state_referenced_locally` otherwise, and the gates allow zero warnings.

## Session: Unified number parsing
- `type="number"` improves the keyboard and blocks letters, but it does not
  unify comma vs dot: a pt-BR comma key lands differently per browser locale.
  Keep number inputs (spinners hidden in `app.css`) AND funnel every money
  or quantity field through `parseDecimal` in `src/lib/numbers.ts`: digits
  with at most one comma or dot, nothing else. Thousands, mixed marks and
  blanks inside are NaN and hit the form error, never a guessed value.
- Blind_attr replaces across modals double `type` where a field already had
  `type="number"` with step/min on nearby lines. Check the diff per file;
  `svelte-check` flags the duplicate, and cascading "no default export"
  errors clear once the markup parses.
- The smoke script shares one scope: a new `const badPrice` collides with
  the existing stock one. Name new bindings distinctly (`badTradePrice`).
- Chained `test:web:update && pnpm test` flakes: the smoke server port is
  still releasing when the second run starts. Space the gates out.

## Session: Shared position card and net estimates
- One shared open-position card (`TradingPositionCard`): the home strip uses
  it compact, the panel uses it in a 1→2→3 grid with age, quote source and
  the target row. Never maintain two position markups again.
- One shared net estimator (`positionPotential`): both panel and strip
  compare `(sellNet − cost) / cost` against the target, where the sale
  repays fees, dedo-duro and the fixed fee from the current venue rules.
  Two call sites with the same formula will drift; one helper cannot.

## Session: Position detail modal
- Tapping a position card opens one shared `TradingPositionModal`: free
  TradingView `widgetembed` iframe (`BVMF:TICKER`, daily, theme follows the
  app), average buy, market price with fetch time, current total, goal price
  with its distance from the market. Strip modal keeps an `Open in Trading`
  button; the panel modal does not need one.
- New server fields (`targetPrice`, `quoteAt`) need no migration — positions
  derive. The smoke same-day case asserts the goal price formula directly
  (1 × 60 @ 3% → R$ 61.84), since quotes stay null without a refresh.

## Session: Card dedup and chart prefix
- When a shared card grows mode-specific lines, keep one line per fact:
  compact shows `avg` then `goal + trend`, detail shows `avg · cost`,
  age, quote and target rows. Two paragraphs rendering the same value is a
  truncation bug waiting for a narrow card.
- TradingView resolves B3 tickers as `BMFBOVESPA:TICKER` in embeds (the
  canonical symbol page 200s there and 404s under `BVMF`). Verify the
  prefix with the symbol-search API before assuming the Google Finance
  naming carries over.

## Session: Net totals and monthly fees
- Card and modal totals are net realizable value (`saleNet`: quote value
  minus sell fee, dedo-duro and fixed fee), shared with `positionPotential`
  so the pill and the number agree. Gross value no longer appears in Trading.
- The monthly panel counts buy fees too (`fees` = buys + sells per month),
  but the exemption ceiling still sees sales only. Zero-sale months render
  "No sales yet — buys don't count toward the ceiling" instead of zeros.
- The goal price needed no change: it already solved the sale net of both
  fees (buy fee inside cost, sell fee plus dedo-duro on the sale). Prove
  "already correct" claims with the user's own numbers before touching code.

## Session: Diary table and card lines
- The diary is a table with one column per levy (B3 fee always, dedo-duro
  sales only with `—` on buys). Wide tables get `overflow-x-auto` plus a
  `min-width`, never squeezed columns.
- A 160px card fits ~22 chars per small line: one fact per line (`avg`,
  then `goal + trend`, then the `Δ to goal` gap). Two facts sharing a line
  truncate, and two lines sharing a fact read as a bug.

## Session: Market card and live-number smoke
- One collapsible Market card holds the holdings rail, the trading rail
  and a single Update + Logs line. Inside it both rails run `bare` (no
  headers of their own); `POST /api/market/refresh` refreshes everything
  in one call and never fails the UI, returning cached data with errors.
- Smoke must never byte-compare live market numbers: FX rates drift
  between two consecutive runs. Record a shape-only projection (status,
  tickers, holding tickers) for refresh endpoints. Also keep forced
  network refreshes after the export block, or real rates and snapshots
  pollute the fixture the restore assertions read.
- The `Δ to goal` line follows the market, not the average: red while the
  quote sits below the goal, green once it reaches it.

## Session: Shared collapse, grouped log, quiet update
- The `Δ to goal` line renders in both card modes from hoisted `$derived`
  values; a fact that lives in one `{#if}` branch is invisible everywhere
  else, same component or not.
- One `CollapsibleSection` owns the toggle pattern (chevron, slide over
  `motionMs(180)`, storage memory). Copy-pasted headers drift; a single
  component cannot.
- The quote log groups by local day (`Today`, `Yesterday`, then dates) as
  pure presentation over `fetched_at` order; the endpoint is untouched.
- The global Update runs a plain fetch, never `loading.track`: the button
  spinner (`marketRefreshing`) is the only feedback, and double-taps stay
  blocked while it flies.

## Session: Single holding dialog
- One `HoldingDialog` with Trade and Config tabs replaces the separate
  buy/sell and add/edit modals. Card tap opens Config, card + opens Trade,
  add opens Config alone. The carousel holds one dialog state instead of
  a modal plus an acting holding.
- When merging two modals, rename colliding state up front (`saving` and
  `error` existed in both) and keep one fullscreen/Escape controller, or
  the tabs fight over the overlay.

## Session: Unknown vs flat vs stale
- Unknown (`—`, no percent), flat (`0.0%`) and stale (`· stale` with the
  quote date in the tooltip) are three different facts and render
  differently. A user who updated yesterday but sees a flat card first
  suspects the baseline; the stale tag answers before they ask.
- Rule of thumb: never reuse the "no data" face for a real zero — check
  the live rows first, then decide whether the display or the data is wrong.

## Session: Grid overflow on mobile
- Grid items default to `min-width: auto`, so one wide card widens its
  column past the viewport — and it only shows once the data loads, which
  is why the page was fine until positions appeared. `min-w-0` on every
  grid `li` plus `overflow-x-clip` on the tab root ends it structurally;
  the intentionally wide diary table keeps its own scroller.

## Session: Page-level overflow guard
- When a scrolled-wider-than-viewport report survives a contained fix, the
  overflow source sits outside the contained subtree — contain one level
  up (here, the page content wrapper) instead of chasing children.
- `truncate` on a flex item also needs `min-w-0`; the class alone only
  works on block children.

## Session: Clip vs hidden, sync init
- `overflow-x: clip` is a no-op on older engines with zero console noise —
  the fix looks shipped while the browser ignores it. Prefer `hidden` for
  guards unless `clip`'s exact semantics are needed.
- Read remembered UI state synchronously at init (guarded try/catch for
  SSR), never correct it in `$effect`: any parent toggle that remounts the
  section replays an open-then-shut flash otherwise.

## Session: Auditable refresh
- A refresh that cannot fail visibly will fail silently: `refreshTradingQuotes`
  now returns per-ticker `{ok, source, price, error}` and the market result
  carries them, so Update names the ticker that did not move instead of
  reporting success with an empty error list.
- Live check beats theory: the user's "PETR4 never updates" reproduced as a
  fetch-failure window, and the same endpoint now answers
  `PETR4 ok via google @ 44.88` on demand.

## Session: Modal inside a clickable card
- A modal rendered inside a clickable card must swallow its own events:
  `stopPropagation` on the overlay click/keydown and on every close
  button. Otherwise closing the modal bubbles to the card beneath and
  opens whatever the card opens — the close-then-reopen flicker.
- Opening worked because that button stopped propagation; closing took
  the same path without it. Audit both directions whenever a dialog
  nests inside a tap target.

## Session: Ripio quote plumbing
- Ripio's public `GET /trade/public/tickers/BTC_USDC` needs no key and
  answers with last/bid/ask plus 24h stats; in Brazil BTC trades against
  USDC, not BRL, so the venue price is shown as USD. The BTC_BRL pair
  exists but returns an empty book — ignore it.
- Throttle-tolerant by construction: 60s cache, stale served on 429 or
  timeout, typed error only on a cold miss. Never let a quote source fail
  a batch: holdings (Coinbase) and Ripio log and refresh independently.
- Smoke tests that write to shared tables must mask what they add:
  `volatile.add` the log timestamps and live prices, or the golden drifts
  every run. Live-shape assertions stay (price-or-error), recorded values
  do not. A venue flag is runtime data, not schema: enabling/disabling
  goes through PATCH, and smoke leaves the fixture as it found it.

## Session: Linkify without a test runner
- Bare URLs become real links in a new dependency-free `$lib/linkify-url.ts`,
  wired into both note pipelines after markdown and before `[[id]]` pills.
  Tag-aware splitting protects injected markup; `"` never matches, so
  attributes cannot break out; display text wraps via `break-all`.
- With no unit-test runner in the repo, the proof is a throwaway Node
  script running the real module under `--experimental-strip-types`
  (13 cases: trailing punctuation, balanced parens, no double-linking,
  script-inert). Keep the module import-free so that stays possible.
- `CollapsibleSection` takes an optional icon snippet; Featured passes a
  gold star matching the note cards.

## Session: Routes per section
- Each section is a route under `(app)` now; `/` redirects to `/notes`.
  The old `+page.svelte` became the `(app)/+layout.svelte` shell almost
  verbatim — state and handlers moved, view branches became `{@render children()}`.
- Tab components (Todo, Principles, Stocks, Businesses) needed zero logic
  changes; only routing-adjacent code died: `fermentario.view`,
  `fermentario.todoView`, `fermentario.business`, `?from=` links.
- New routes render on the server on first hit: any `navigator` /
  `matchMedia` at component init 500s the page (old code never hit this
  because tabs only mounted client-side). Guard browser globals at init.
- Smoke probes the new paths plus the root 307; the golden regrows once.

## Session: Routes instead of view state
- Mounting a route per section deleted an entire class of bugs: no `view`
  state, no sessionStorage restore, no `?from=` return links, no stacked
  modals surviving navigation. The old +page became the (app) layout
  almost verbatim; only navigation and the view switch changed.
- New routes that touch `window`/`navigator`/`matchMedia` at component init
  500 on first SSR hit (TodoTab, StocksTab, PrinciplesTab all had the same
  shortcut snippet). Guard browser globals at init; the diagnostics page
  rule already said this.
- Unknown org slugs render an explicit unknown-venue view with a way back
  instead of a dead panel or a wrong org's data. Route params are user
  input; the component must handle the miss.

## Session: Private /admin move plus public homepage
- Moving the `(app)` group to a real `/admin` prefix is a file move plus a
  link sweep: the layout parses segment 2 when segment 1 is `admin`, every
  `goto`/`href` gains the prefix, and old section URLs become one-line 307
  stubs. `note-links.ts` and `search.ts` were the hidden links: timeline
  hours and the search palette bypass the layout.
- One shared note type lies: journal `Note` requires `featured`/`video` while
  UI `types.ts Note` keeps them optional. A new flag (`published`) must land
  in both, plus `NoteRow`, `rowToNote`, restore columns with a fallback, and
  the PATCH fast path — otherwise the golden shows the field missing in one
  surface only.
- Smoke node ids shift when a route is added (`admin/+page.ts` moved `/`
  from `[0,2]` to `[0,3]`). The `GET /` raw-body check flags it; regrow the
  golden and confirm the diff is only the id shift.
- `CommentItem` action handlers became optional so the public note page can
  reuse the component read-only without dead buttons.

## Session: Server-rendered public pages plus note covers
- Public pages must SSR for crawlers: the homepage fetched `/api/public/notes`
  in `onMount`, so bots saw a loading shell. A `+page.server.ts` using
  `listNotesPage` directly ships HTML; client fetch stays only for Load more.
  Same for the note detail (universal `fetch` loader replaced by a server
  loader with the published check). The smoke `hasNoteText` flag on
  `page:/notes/[id]` now proves body content in HTML.
- Random test ports leak into absolute URLs (canonical, `og:url`, embedded
  server data) and break the golden on every run. Mask `base` to `<base>` in
  the smoke `mask()` next to the existing workdir masking; two consecutive
  runs on different ports prove it.
- Note covers mirror the stock photo system: one row per note in
  `note_photos` (unique index, replace on upload), same
  `decodePhotoUrl`/`fileToPhotoUrl` helpers, immutable byte serving by photo
  id. Both edit surfaces (timeline dialog, admin detail form) share the
  `undefined`-keeps / data-URL-replaces / `null`-removes convention.

## Session: Principle backlinks
- The reverse of `[[id]]` links needed no new table: a `LIKE '%[[id]]%'`
  pre-filter on note content plus the exact `noteLinkIds` re-check stays
  correct (uuids carry no LIKE wildcards) and scales from content size, not
  link count.
- Adding `GET /api/principles/[id]` exposed that no `getPrinciple` existed;
  the single-principle endpoint now guards 404 before returning `mentionedIn`,
  so the route never answers 200 with empty backlinks for an unknown id.

## Session: Public config base
- Public visitor settings need a separate DB namespace from private admin
  preferences. `public_config` holds only values safe to serve anonymously,
  while browser localStorage remains the admin/theme local cache.
- A config sanitizer used by both reads and writes must respect column-name
  boundaries. Mapping `site_title`, `notes_enabled`, and
  `show_cover_images` to camel-case before `sanitizePublicConfig` caught a
  bug where same-named `description` saved correctly while other fields
  silently fell back to defaults.

## Session: Fold reload cap, sound toasts, Market action line
- A persisted fold is not just a flag: WebKit renders `line-clamp` alone
  half-contracted, so every code path that recreates the folded state
  (manual fold via `finishFold`, reload via the measure pass) must leave the
  same one-line `max-height` cap + `overflow-hidden` on the wrapper. The
  reload path was missed for months because Chromium emulators clamp
  correctly; test WebKit behaviour in a real WebKit engine.
- Toast sounds belong to the global `Toasts` mount (`showToast(text, tone,
  sound)`), never to callers. WebAudio needs a user gesture before it can
  play: unlock the `AudioContext` on the first `pointerdown`/`keydown`, and
  check `state === 'running'` before scheduling, so pre-gesture alerts still
  show the toast and simply stay quiet.
- Value-crossing notifications must be edge-triggered with persisted keys
  (`ferm:trading-goal-alerts`): a polling surface re-reports the same hit
  every minute otherwise. Forget the key when the value drops below or the
  entity disappears, so the next crossing rings again.
- `CollapsibleSection` gained `actionsOnExpandOnly` — group-header actions
  that only make sense for visible content hide with the collapsed body.
  The `actions` slot stayed unused elsewhere, so the default keeps every
  other section identical.

## Session: Library EPUB reader + live-journal corruption incident
- NEVER run the `sqlite3` CLI against a journal file while the app holds it
  open in WAL mode. The CLI's close-checkpoint deleted the WAL index under
  the running server; every page read after that returned `disk I/O error`
  and the app wrote two 0-byte pre-migration backups. Recovery: the main db
  file was intact (verify with `integrity_check` on a COPY, never on the
  live file), the stale process was killed, and a fresh `initialize()`
  opened cleanly and ran the real backup + migration. The safeguard held:
  migrations abort when the backup fails, so no schema change was applied
  over a dying handle.
- `journal-store.initialize()` caches `initError` for the whole process:
  the "Try again" button on the journal-error page cannot recover from a
  connection-state failure because every retry re-throws the stored error
  without touching the file. A real fix (retry via `resetJournalStore()`)
  is still open.
- epub.js measures its container at mount: a `height: 100%` chain under an
  ancestor with only `min-h-dvh` resolves to 0 and renders a blank page.
  The reader root must be `h-dvh` (definite) all the way to the mount div.
- The reader route must opt out of the admin shell (Market card, section
  bar, composer): children of `/admin/*` all inherit `admin/+layout.svelte`
  unless the layout branches. `bareReader` (pathname starts with
  `/admin/book/`) renders the page with no shell chrome.
- Multipart smoke POSTs (`FormData` upload of the EPUB) need the
  `origin: base` header like every other non-JSON POST, or the SvelteKit
  CSRF check 403s before the route runs.
- `pnpm add epubjs` ships its own types, but the npm package re-exports
  them only as `import('epubjs').Book` etc. for named classes; the default
  export's instance types are easier handled as `any` behind the component
  boundary than fought.
- The `GET / homepage` golden stores raw SSR HTML, so Vite's 8-char asset
  hashes and the SvelteKit nonce changed it on EVERY rebuild — a gate that
  cries wolf. `mask()` now replaces `.<hash>.js|css` with `.<hashed>` and
  `__sveltekit_*` with `__sveltekit_<nonce>`; one rebuild later, the
  comparison proved the run is stable.
- epub.js `determineType()` keys on the URL EXTENSION: `/api/books/id/file`
  (no `.epub`) opened as a DIRECTORY — it fetched `META-INF/container.xml`,
  the router 404'd, and `display()` hung forever: black screen, no error.
  Binary sources must be fetched to an ArrayBuffer and passed to `ePub()`.
  A silent-hanging third party should always be wrapped in a visible
  loading state and an explicit failure surface.

## Session: Reader controls toggle + paged notes drawer
- epub.js `Annotations.highlight(cfi, data, cb, className, styles)` styles
  the mark through the SVG pane: only SVG attributes (fill, fill-opacity)
  apply; CSS properties pass through silently and the mark keeps the engine
  default. Read the installed source, not the docs, for third-party shape.
- Selection text is not guaranteed in `contents.window` on iOS: read the
  window selection first, then fall back to
  `rendition.getRange(cfiRange).toString()`; only dismiss the toolbar when
  BOTH come back empty (epub.js debounces `selectionchange`, so a clearing
  emission arrives right after the real one).
- Tap-to-toggle over a third-party iframe needs four guards working
  together: touch duration (<400 ms) and moved distance (<12 px), the
  synthetic click that follows touchend (timestamp suppress), taps landing
  on interactive targets (`closest('a, button, [ref]')`), and open overlays
  (their tap closes the overlay instead).
- A drawer list scrolls in its OWN box: an IntersectionObserver with the
  default viewport root never fires for content clipped by that box. Pass
  `root: scrollContainer`. (Repo rule again: copy the existing
  TradeHistory sentinel, do not invent a second loader.)
- Client-side re-sort of a paged list (notes by CFI) is a hidden bug: it
  only sorts the loaded page and contradicts the cursor order. Paged lists
  keep strict server order.
- WebKit (iOS Safari) does not fire `selectionchange` in iframe documents,
  so epub.js's `selected` event — and every highlight flow built on it —
  is dead there, while Blink works: the symptom is the native Copy bubble
  and nothing else. Fix by reading the iframe selection on the forwarded
  `touchend`/`mouseup` and building the range with the library's own
  `new EpubCFI(range, contents.cfiBase)`; dedupe with the native event by
  CFI, and schedule the capture before any tap/duration guard (the
  selecting gesture is precisely the one that fails those guards).
- Silent guards are debug-hostile: `if (!ctor) return` in the selection
  capture made a possible import-interop failure indistinguishable from
  "user selected nothing". Guard, then TELL (toast) when the precondition
  breaks during a real gesture.
- CJS interop with epub.js: prefer `rendition.epubcfi.constructor` over the
  dynamic-import named export for the EpubCFI class — the instance always
  exists inside the engine, no bundler detection involved.
- iPhone Safari (WebKit) never shipped element requestFullscreen: any
  "fullscreen" UI must have an honest fallback (hide chrome + Add to Home
  Screen hint), not a dead button.
- `rendition.getContents()` is an ARRAY of view Contents, not one Contents.
  Passed to a reader expecting `{ window }`, every property was undefined
  and the selection poll did nothing — silently, again. This is what three
  "fixed" rounds in a row actually shared.
- Stop asserting behavior from source-reading alone: the reader now has a
  real-WebKit end-to-end script (`scripts/reader-webkit-check.mjs`) that
  runs the actual engine iPhone uses. It proved the capture chain end to
  end (toolbar → CFI save → SVG mark → no ghost) and it would have caught
  the array bug on the first minute.
- Sandboxed content iframes isolate EVENT REALMS for script-generated
  dispatches: `document.dispatchEvent` from a CDP/evaluate context does
  not reach listeners added in the parent realm — but TRUSTED input
  (real mouse/touch hit-testing) does, and so do listeners the parent
  registers directly on the frame document. Never "prove" a broken event
  chain with synthetic in-frame dispatch; use trusted input (Playwright
  `page.mouse`) or the real device.
- A capability the platform does not have must hide the CONTROL, not
  explain the gap: the fullscreen button "worked" by toasting how to add
  the app to the Home Screen — on a phone, that is a dead button with a
  tutorial attached. Feature-detect the exact API surface
  (`Element.prototype.requestFullscreen` etc.) and render the button only
  when the gesture will truly do something.
- Floating controls over an always-white surface (the book paper) need
  light-surface contrast in BOTH app themes: the dark-mode variant of the
  restore-eye pill (dark glass, faint icon) was invisible over the white
  page. Match the pill to the surface it floats on, not to the app theme.
- marks-pane binds its click proxy to the iframe's contentDocument AT PANE
  CREATION; srcdoc documents get replaced, and then mark taps die silently.
  Never rely on that proxy alone for mark interaction: hit-test the
  annotation rects from the live gesture (parent coords) as fallback. The
  pane SVG is pointer-events:none, so harness taps must dispatch on the
  mark element itself.

## Session: Note fullscreen and editor details
- Optional editor details should follow the note data, not the viewport:
  open the fold when an icon, title, video or cover is present; the date alone
  is not optional metadata. A desktop media query must not force it open.
- A distraction-free note view needs an in-app fallback as well as browser
  fullscreen. A visible exit control and Escape must work in both modes,
  including platforms that reject the Fullscreen API.

## Session: Ripio credentials + signed market quotes
- Ripio Trade signs private GETs as `base64(HMAC-SHA256(secret, Timestamp +
  "GET" + Path))` with an EMPTY payload and the path WITHOUT query, sent as
  `authorization/timestamp/signature` headers; the public tickers are
  documented to lag up to 30 s, so the signed `/trade/ticker/{pair}` is the
  real-time source. Verified against apidocs.ripio.com, not guessed.
- Secrets live in the journal DB (backups are the restore point), but the
  API surface must never echo them: PUT/GET/DELETE report only
  `{configured, updatedAt}`. Smoke asserts the absence of `token`/`secret`
  keys in every response — the leak test is part of the gate.
- HMAC without a Node-only dependency: WebCrypto (`crypto.subtle`) + `btoa`
  run identically in Node 22 and any WebView, keeping journal.ts engine-
  neutral like the rest of the data layer.

## Session: Copyable fold bodies + loud Ripio panel
- A whole-text `<button>` for folding steals drag-selection: on desktop the
  tap-to-fold gesture fights copy-select and on WebKit the button's layout
  height also ignored `line-clamp` before. The fold control must be its own
  small button (chevron) beside selectable text, never over it.
- Fixed-height modal bodies measured only on tab change clip late content:
  async status chips and result lines inside Settings tabs rendered
  invisibly below the old height (the Ripio "Test quote does nothing" bug).
  A ResizeObserver on the measured element keeps the animated height honest
  for content that arrives after mount.
- Ripio auth rejections must be visible: the signed ticker 401/403 now
  answers with `authError: true` beside the public fallback price, and the
  panel states it in amber instead of showing nothing.

## Session: Ripio vs global BTC comparison cards
- A read-only comparison card must reuse the canonical stored price (the
  fx_rates Coinbase BTC row refreshRates already maintains), never a second
  ad-hoc fetch: two numbers that can drift would make the comparison lie.
  Serving from fx_rates also makes the card free — no extra network.
- Any new function that touches shared log tables must be checked against
  the golden immediately: getGlobalBtcQuote logging its own Coinbase fetch
  duplicated the BTC/coinbase quote-log entry and broke the smoke's Logs
  contract on the first run. Reads that only refresh a comparison should
  not write the fetch log at all.
- `loadRipio` reused one `force` suffix for two URLs. The Ripio URL already
  had `?pair=`, so `&force=1` was right; the global URL had no query, so the
  card's Refresh asked `/api/quotes/btc-global&force=1`, got the 404 HTML,
  and cleared the card. Build one flag per URL (`?force=1` vs `&force=1`)
  instead of sharing a fragment across endpoints with different shapes.

## Session: Ripio full trading + side-aware spread
- Bulk find/replace poisoned its own anchor: swapping every 'BRL' to a new
  `cur` constant also rewrote the constant's initializer to `… : cur` —
  a self-referential $derived. Replace the definition FIRST, or exclude it.
- Ripio's PUBLIC ticker answers with bid/ask too (the docs only advertise
  them on the signed Market schema): the side-aware spread works with or
  without an API key. Feature the data the response actually carries.
- authError on the live card caught a real key problem while testing — the
  user's stored Ripio key gets 401/403. Loud surfaces are diagnostics.

## Session: Nostr section (publish + backup + heatmap)
- The relay list for an account comes from NIP-65 (kind 10002) fetched
  from public relays at save time and merged with the configured list —
  never hardcode a single relay; the user's personal relay is just one
  entry. Discovery runs server-side (nostr-tools + global WebSocket) so
  the nsec never reaches the browser.
- The nsec is stored in plaintext in the journal DB (local-first, same as
  api_credentials); backups carry it. Warn in the UI and never echo it.
- Nostr events are stored locally AND pushed to relays: the local copy is
  the durable record; relay publishing is best-effort (Promise.allSettled).
- "Publish a note" must never auto-publish a Fermentario note: loading a
  note's text into the textarea is a draft, and only the Publish button
  signs and sends. The user is explicit about this.
- The heatmap shows two series (published notes amber, replies blue) on
  one grid; the hue leans toward whichever series dominated that day, and
  the tooltip shows both counts.

## Session: Nostr section + config modal carousel
- The config modal's tab strip overflowed because five pills no longer fit
  on one row; a `flex-wrap` attempt was rejected — the right pattern is the
  section bar's horizontal snap carousel (`no-scrollbar -mx-1 flex min-w-0
  flex-1 snap-x gap-2 overflow-x-auto px-1 pb-1`).
- The modal body's fixed height + `overflow: hidden` clipped late content
  (status chips, test results). The ResizeObserver must observe the
  first child (the actual panel content), not the clipped container.
- `ws` is not a dependency: Node 22 ships a global `WebSocket`. Use
  `useWebSocketImplementation(globalThis.WebSocket)` so nostr-tools'
  SimplePool works in route handlers without adding a package.

## Session: Embedded relay, owner gate, and the smoke entry point
- The relay's write gate compared `event.pubkey` (hex) with the stored
  `nostr_profile.npub` (bech32). Every owner write got
  `OK false restricted: not the owner`, and the HTTP publish path still
  stored its copy locally, so the section looked fine. Decode the npub with
  `nip19.decode` (or store the hex) before comparing. When the gate is
  bypassed this way, the only symptom is an empty `publishedTo`.
- `pool.publish()` **rejects** on `OK false` and on a connection failure; it
  does not resolve with a reason. `Promise.allSettled` then shows no
  fulfilled entry. A publish that wrote locally but reached no relay looks
  like success unless the caller checks that list.
- `scripts/start.mjs` is now the runtime entry. It imports `build/index.js`,
  takes adapter-node's `app.server.server` (a real `http.Server`) and adds the
  relay's `upgrade` listener. `node build/index.js` alone has no relay, so the
  smoke test must spawn `scripts/start.mjs` — and still assert that
  `build/index.js` exists after a build.
- `GET /relay` is an ordinary SvelteKit route serving the NIP-11 document.
  Add `/relay` to both `hooks.server.ts` allowlists (no journal, journal
  error) or the redirect to `/welcome` answers the client's discovery request.
  A normal GET never reaches the WebSocket upgrade listener.
- The relay owns a second `better-sqlite3` connection. Re-read
  `data/registry.db` (active id and path) before each operation and reopen on
  change: restore and journal switch replace the file under it. `INSERT OR
  IGNORE` by event id makes repeated syncs and socket retries harmless.
- `FERMENTARIO_NOSTR_RELAYS` (comma separated) replaces the fallback discovery
  relays. The smoke test points it at `ws://127.0.0.1:<port>/relay`, so
  discovery and publish never touch the network; mask the `ws://` form of the
  base in the golden, not only `http://`.
- Schema 32 adds `nostr_events.pubkey` and backfills it with
  `json_extract(raw_event, '$.pubkey')`; filters by author need that column,
  and the raw JSON stays the source for serving events.

## Session: Relay switch, dev attachment, and masking zero
- The dev server shares one HTTP server with Vite's HMR socket. A relay
  listener that destroys every upgrade whose path is not `/relay` kills HMR,
  and Vite's own listener never sees the request. Pass
  `strictPaths: false` there: the listener returns without touching the
  socket when the path differs, and the next `upgrade` handler gets it.
  Production keeps the strict default.
- Vite's `server.httpServer` is typed as `http.Server |
  http2.Http2SecureServer`. `attachRelay` wants the plain HTTP/1 server, so
  the dev plugin casts (`as unknown as Server`). The cast is truthful: a dev
  server is not HTTP/2.
- `checkJs: true` covers any `.mjs` that enters the program — here the relay,
  because `vite.config.ts` imports it. `scripts/start.mjs` escapes only
  because nothing typed imports it. better-sqlite3's `get()` returns
  `unknown`, so each row needs a JSDoc cast; every callback parameter needs
  a type. Run `pnpm run check` after editing a script that a typed file
  imports.
- Vite restarts itself when `vite.config.ts` or an imported `scripts/*.mjs`
  changes (`scripts/relay.mjs changed, restarting server...`). The old relay
  listener dies with the old server and the new one attaches to the new
  `httpServer`; no manual restart is needed for relay edits, only for edits
  Vite cannot see.
- The smoke script's `volatile` set collected a real `0` (a reading position
  index), so `volatile.has(value)` masked *every* legitimate zero: counts,
  balances, `changePct`, and a synthetic `status: 0`. Zero is never a fresh id
  or timestamp. Mask numbers only when they are non-zero; otherwise the golden
  hides real values and a changed zero passes unnoticed.

## Session: Automatic paginated backup
- A backup that only runs when a page is open is not a backup. The sync loop
  is owned by the admin layout, not the Nostr section: it starts on every page
  load when an account is configured, and reactively when an account is saved
  (a shared rune store flips). No account means no request. The section only
  reads progress and can nudge `Sync now`.
- The loop pages newest batch first so new posts arrive even when the history
  is already stored.
- NIP-01 `until` is inclusive, so the next page re-includes the previous
  page's oldest event. That is fine because `INSERT OR IGNORE` drops the
  duplicate, but it means each page advances by `limit - 1` when using
  `until = nextCursor`. Use the oldest `created_at` as the cursor, not
  `oldest - 1`: subtracting one skips events that share that timestamp.
- A short page does not prove the end. Relays apply `limit` per relay and cap
  it below what the client asks, so the aggregate can return fewer than
  `limit` while older events exist. The loop must continue while the page
  added something new (`imported > 0`) and stop when it adds nothing. That
  costs one extra request at the end of the history and is the only reliable
  stopping rule.
- `imported` must come from a row-count delta around the batch, not from
  `events.length`, because the same event arrives from several relays.
  Dedup is already guaranteed by `nostr_events.id` (`TEXT PRIMARY KEY`,
  `INSERT OR IGNORE`) and by the id Map inside `fetchOwnEvents`.
- Two tabs would fetch the same pages in parallel and double the relay load.
  An in-process `running` flag in a server module answers the second caller
  with `409`; the client treats it as "someone else is doing it" and stops
  without an error. A server module is a single process under adapter-node.
- Pace the pages: 2 s between batches keeps a long account from looking like
  a burst. The loop is background work, so the delay costs nothing visible.
- `lastSyncAt` belongs in the registry (`app_state`), not in the journal: it
  reports the last check even when a run imported nothing, survives a
  restart, and does not change the journal's schema.
- In the smoke, a new check that records a whole profile response carries
  `stats.lastAt` and `lastStoredAt` (runtime values that no `volatile` entry
  covers). Record a sanitized body (`{ lastSyncAtSet: true }`) instead, or the
  golden changes between runs.

## Session: Mini apps and time tracker
- A schema-adding migration bumps `LATEST_SCHEMA_VERSION`; `scripts/web-smoke.mjs` asserts the legacy import registers the active journal at that version, so add the migration and update the smoke check together.
- A persistent bottom indicator must share space with the composer: reserve extra bottom padding and offset fixed elements by `var(--composer-h)` plus the indicator height, or the counter, FAB and composer overlap.
- Client-only usage/order state (mini app opens) can live in local storage; server-side state is needed only for data that must survive across devices or live in the journal (time entries).
- The repo already has `ConfirmDialog.svelte`; never use `window.confirm` for a destructive action. Keep the pending target in component state (`pendingDelete = entry`), then call the API from the dialog's `onConfirm`.
- A delete changes data that another component already fetched. `TimeTrackerChart` takes a `revision` prop and reloads in `$effect`, because it otherwise keeps stale bars until remount.
- A single-ticker refresh must write the same quote to both surfaces, so it goes through one extracted write helper (`storeTradingQuote`), not a second copy of the SQL. Keep `refreshMarket` on its existing multi-ticker run: adding a per-ticker path must not change the global button. Guard the holdings update with `price_auto = 1` and `category != 'cash'`, or one click overwrites a hand-set price.
- The admin layout maps the URL segment to a section and used `'notes'` as the fallback for anything unknown. A new page under `/admin` then selected the Notes pill and rendered its composer. Return `null` for an unknown segment and type the fallback as `View | null`; do not hide an unknown route inside a real section. Add the page to `scripts/web-smoke.mjs` so the golden records its chrome.

## Session: Ripio spread in the fees modal
- One field, one meaning. Ripio needs its spread, not a copy of the B3
  cost rules: the modal now shows Fee %, Spread % and Fixed fee for Ripio,
  and keeps Dedo-duro % and the monthly limit on B3 only. Do not build a
  second cost model when one column and one subtraction answer the question.
- The spread belongs to the sell side of the projection, not to recorded
  orders: an order stores the price the user actually got, so adding the
  spread there would count it twice. It lowers `netValue` and raises
  `targetPrice` through the same `1 − fee − spread − irrf` rate.
- A schema-adding migration also means: bump the hardcoded version check in
  `scripts/web-smoke.mjs` (the legacy-import assertion), then update the
  golden with `pnpm run test:web:update` and read the diff. Here every diff
  was the new `spreadRate` key and no B3 number moved, which is the proof
  the spread is inert on B3.
- A global market refresh (`trading:changed`) re-read only the trading
  summary, so the Ripio comparison card kept its old venue and Coinbase
  prices while the position cards moved. Any component that shows data from
  a second endpoint must re-read it in that handler too; the summary is not
  the whole page.
- Ripio sells a coin against a stablecoin: its only Bitcoin market is
  `BTC_USDC`, quoted in dollars, and the app must keep that string as the
  stored ticker because quotes, positions and orders are keyed by it. The
  screens should still say `BTC` — `src/lib/trading-pairs.ts` maps label to
  pair (`venuePair`) and back (`coinLabel`) at the UI edge. Never rename the
  stored ticker to make the order form look nicer.

## Session: Trading totals across venues
- A collapsed section unmounts its children, so a total that must stay in
  the header cannot live inside the body. The strip's positions, totals and
  goal alerts moved to `src/lib/trading-strip.svelte.ts`; the layout starts
  that store once, and the collapsed summary and the rail read one state.
- Money from two venues in two currencies never adds up directly. Convert
  each venue sum to USD with `fxToUsd()`, then rebuild BRL and UYU by
  dividing by the stored rate, exactly like holdings `displayTotals`. A
  missing rate stays `null`, never 1:1.
- The goal is defined on net after sell costs, so "at goals" is
  `cost × (1 + targetPct)` and needs no quote. "Now" sums `netValue` and
  reports the count of positions without a quote instead of counting them
  as zero.
- `/api/trading/strip` now answers `{ positions, totals }`. The web smoke
  records it, so run `pnpm run test:web:update` and read the diff: the only
  new keys were `totals`.

## Session: Ripio spread lines removed
- The two BTC cards state the two prices; the spread, bid/ask and
  "vs Coinbase" lines under them read as noise, so they are gone.
  `btcCompare` and its fallback branch went with the markup: leaving a
  derived value with no reader only hides dead code in the file.

## Session: Ripio cannot be disabled
- Ripio is always on, so the venue panel has no `Disable` button and no
  confirmation dialog. Do not re-add a switch for a venue that must never
  leave the strip.

## Session: Correcting the latest order
- An edit is the same shape as a delete: only the latest order of a venue
  may change, because earlier rows are the cost basis of the sales that
  follow. `updateTradingOrder` repeats that guard and recomputes value,
  fees, net and `month` from the venue rules; the API never trusts the
  client's numbers.
- Do not let an edit move the date behind the previous order. The replay
  would reach a sale with no open position, so the new date is rejected
  when it is earlier than `MAX(date)` of the other rows.
- A rename would orphan `trading_targets`, which is keyed by org and
  ticker. The edit sheet opens prefilled with the ticker disabled; a wrong
  ticker is a delete plus a new order.
- A sale still has to close the full position: the edit path replays the
  other orders and rejects a quantity that does not match.

## Session: Selling from the position card
- A full-position sale belongs to the position, not to the header or the
  diary: the card's `Sell` button opens a sheet that asks only for the
  offer price and the date, prints gross and net, and then asks for a
  confirmation. The top `− Sell` button is gone; do not re-add it, because
  it forces the reader to retype the quantity the app already knows.
- Nested buttons inside the card's `role="button"` wrapper need
  `e.stopPropagation()`, or the tap opens the trade detail behind the sheet.

## Session: Percentage precision on trading surfaces
- The card printed the position trend with two decimals and the sale sheet
  printed the same trend with one, so the same P&L read as `-0.27%` and
  `-0.3%`. It was rounding, not arithmetic. Every profit or delta
  percentage on a trading surface now uses `toFixed(2)`; the goal rate
  keeps one decimal, because it is a setting the user types.

## Session: Money at the goal on the card
- The goal line now states the net and the gain, derived on the client as
  `cost × (1 + target)` and `cost × target`. Those are the same numbers the
  server puts in the diary (`netAtGoal`), so the card needs no new field:
  the cost basis already carries the buy fee and the goal price already
  carries the sell fee.

## Session: Cost rules snapshotted per order
- A venue fee is not a global that recomputes history. `trading_orders` now
  stores `fee_rate`, `spread_rate`, `irrf_rate` and `fixed_fee` (migration
  37), and `updateTradingOrder` recomputes from that row, never from
  `trading_orgs`. Editing a fee in Fees changes new buys only.
- The goal price is a property of the buys that opened the position, so it
  uses the net-weighted average of their rates (`goalRules`). Without that,
  a fee edit silently moved the target of a position that already existed.
  The market projection (`netValue`, `sellFees`) still uses today's venue
  rules: a sale happening now really pays today's fee. Two meanings, two
  sources, each labelled.
- Multi-buy positions blend their rates by net. It is an average, not a
  replay; a fixed fee is taken as the largest buy rule, because one sale
  pays it once.
- The smoke test hardcodes the journal schema version (`web-smoke.mjs`) and
  now says 37. Bump it with `LATEST_SCHEMA_VERSION` on every migration, or
  the import check fails before any page runs.

## Session: Time entries on the tag pages, and a running-timer edit
- `listTagCounts` is a UNION over the three tag tables. A tag that only a
  time entry carries was invisible, so the time tracker's tags never showed
  on `/admin/tags`, even though the timer card printed the chip. The union
  now includes `time_entry_tags`, `TagCount` carries `time`, and
  `/api/time-tracker?tag=<tag>` lists the entries for one tag. A tag page
  proves the source list, not the card.
- Editing a running timer needs a write path, not a client-side patch.
  `PATCH /api/time-tracker/<id>` rewrites `comment` and its tags from the
  same parser that starts a timer, so text and tags never disagree. The edit
  field is prefilled with `withTrailingHashtags`, because one editable string
  for both is simpler than a separate tag editor.
- Hashtags were trailing-only, by design, for notes. A timer typed as
  `#cubiq deep work` therefore stored no tag at all, and no tag page could
  find it. Time entries now accept a leading run as a fallback, and migration
  38 backfills the existing rows. Keep the rule narrow: a hashtag in the
  middle of prose stays text.
- `kill <pnpm pid>` does not always kill the node child that holds port 3000.
  The next server log can still say `Listening` while requests go to the old
  process, which imports build chunk names the new build deleted
  (`ERR_MODULE_NOT_FOUND` in `/api/tag-cloud`). Confirm with
  `lsof -nP -iTCP:3000 -sTCP:LISTEN` and kill the listener pid before the next
  start.

## Session: Time tracker chime interval
- A repeating alert must be counted from `startedAt`, not from a tick count.
  `setInterval` in a background tab is throttled and can jump several marks;
  comparing `floor(elapsed / interval)` against the last fired mark sounds once
  instead of a burst after the tab wakes.
- On load, set the last fired mark to the current one. Otherwise a page opened
  after 40 minutes of a 15-minute alert chimes three times at once.
- Changing the interval mid-run must re-anchor the same way, to the current
  mark, or a smaller interval chimes for every mark already passed.
- The interval is a browser preference, not journal data, so it lives in
  `localStorage` under `fermentario.time-alerts` and needs no migration. It is
  set before the timer starts and editable while it runs, from the same panel.
- `playChime()` reuses the gesture-unlocked `AudioContext` in `$lib/sound.ts`.
  No audio files, and silence before the first interaction is a browser rule.

## Session: Public page column width
- The `/admin` container width comes from `contentWidthClass(config.contentWidth)`,
  a browser preference in `localStorage['fermentario.config']`. The server cannot
  read it, so the public homepage rendered `max-w-2xl` while `/admin` was
  `max-w-4xl` in the same browser. `/` now reads the same entry on mount and
  passes the class to the container and to `TimeTrackerBar`.
- A hardcoded width in a public page is a bug: any page outside `/admin` must
  call `contentWidthClass()` with the stored `contentWidth`, as
  `/notes/<id>` already did.

## Session: Repeating chime
- A repeat alert needs its own timer, separate from the one-second ticker: the
  ticker decides *when* a mark starts, the repeat interval decides *how often*
  and *how long* it sounds (`2.5 s`, `30 s` or until stopped).
- Stop the repeat in the same places the timer stops (stop, discard, delete,
  ticker teardown). Otherwise a discarded timer keeps chiming behind an empty
  card.
- One timer can cross a new mark while an old repeat still sounds. Clear the
  repeat before playing the new mark, so two intervals never overlap.
- Keep the mode beside the interval in browser storage
  (`fermentario.time-alert-mode`) and read both in `load()`; a default of
  `once` in the initial state keeps SSR and hydration identical.

## Session: Tools outside /admin
- Tools are not admin features. `MINI_APPS` points at `/tools/<id>`, and the
  pages there read no `APP_KEY` context. The admin layout must not mount the
  mini apps button or the modal: the root layout does, once, for every route.
- `MiniAppsFab` sits in the root layout, so its `fixed` position is global.
  The only opt-out is `/admin/book/*`, where the reader owns the viewport.
- The root layout calls `timeTracker.load()` when `loaded` is false. Without it
  the button cannot show its running dot on pages that have no timer bar.
- The public homepage lists tools from the same `MINI_APPS` array, so a new
  tool appears in the modal, the palette and the homepage at once.

## Session: Shared public header
- `PublicHeader` is the single header for non-admin routes: site title, `Admin`
  pill, and a home button only off `/`. A new public or tool page renders it
  inside its own width container; do not copy the old inline homepage header.
- The tools page needs `+page.server.ts` with `getPublicConfig()` for the title,
  the same call the homepage uses. Without a loader the header title is blank
  until a client fetch finishes.

## Session: Quick note mini app
- A scratchpad must not live in `notes`: a hidden row still reaches the
  timeline, tags, search and publishing. One table with `CHECK (id = 1)` keeps
  the surface small, and every reader stays one row.
- Autosave needs its own write on close. A 3 s interval alone loses the last
  keystrokes when the modal closes; `close()` fires a final save without
  blocking the animation.
- A mini app that opens UI instead of a page needs `kind` in `MiniAppDef`.
  `href` becomes optional, and every entry point (picker, palette, homepage)
  goes through `openMiniApp(app)` so they cannot drift.
- The smoke schema assertion and the legacy fixture both carry the schema
  number: bump `journal.schema_version !== 38` in `scripts/web-smoke.mjs` with
  every migration, or the run stops before any check.
- `onkeydown` is lowercase in Svelte 5 component props; `{onKeydown}` shorthand
  fails type checking on a DOM element.

## Session: Quick note is local-first
- A scratchpad the user types in must never depend on a round trip. The first
  quick note loaded from the server and saved every 3 s, so a reload before the
  first tick lost the text. It now writes `localStorage` on every keystroke,
  synchronously, and never reads the server on open.
- The server copy is an explicit backup. Keep its button disabled until a login
  exists (`quickNote.signedIn`); do not wire backup into open, close or typing.
- Local writes can throw (private mode, quota). Catch them and show the error in
  the header; never let a textarea guard swallow the failure silently.

## Session: Quick note local-first follow-ups
- A command palette that lists mini apps must keep them in the result set while
  typing. Showing apps only for an empty query makes typing "quick" hide Quick
  note. Filter apps in the same derived list and offset the hit indices by the
  app count so ↑/↓ and `Enter` walk one sequence.
- The backup button is enabled while admin stays unprotected. The login will
  flip `quickNote.backupEnabled` per session; do not hard-code false.
- Shortcut labels belong to the app definition (`shortcut: ['Mod','Shift','K']`)
  with `Mod` resolved to ⌘ or Ctrl at render, so the modal, palette and any
  future surface cannot disagree.

## Session: Help dialog, slogan and chime feedback
- A shortcut that is not in `src/lib/shortcuts.ts` does not exist for the user.
  The registry, the help dialog and AGENTS.md must move together.
- Chime feedback needs its own short state. `alerting` is false in `once` mode,
  so a 1.6 s `chiming` flash set by `#startAlert()` drives every animation.
- Full-screen memory belongs in local storage next to the note, not in the
  server row: `fermentario.quickNote.full`.
- Migration 40 rewrites only the exact old placeholder `Published notes.`, so a
  user-written description survives.

## Session: Escape, search scope and header scope
- A dialog keydown handler on the panel only fires when focus is inside it. The
  mini apps picker, the help dialog and the quick note listen on `window`
  instead, guarded by the open flag; the quick note keeps a local handler only
  to stop the same Escape from running twice.
- The market rail is section furniture, not page furniture. Use an exact route
  list plus the trading prefix rather than "not heatmap" logic, so new detail
  pages are excluded by default.
- Search kinds carry their destination in `searchHref`. Composite ids such as
  `<org>|<ticker>` keep rows unique in a keyed list and still resolve to one
  route.

## Session: Note titles, save keys and public insets
- Migration 41 adds `notes.title` with a non-null empty default. Every note
  query uses `SELECT *`/`SELECT n.*` and maps through `rowToNote`, so the new
  field reaches the API and both pages without further SQL.
- A title-only PATCH must enter the flags fast path. Without `title` in that
  condition the request falls through to the content path, which rejects an
  empty body with `empty note`.
- `setNoteTitle` updates `updated_at` but never touches FTS, vectors or tags:
  the title is metadata, not note text. It collapses whitespace before the
  120-character cap, because the API accepts more than the single-line input
  can send.
- The time tracker page had two horizontal insets (the tools page wrapper and
  `TimeTrackerTab`). The tab now adds none; the page owns `px-2 sm:px-6`, so
  the tracker lines up with the header at every width.
- `EditNoteDialog` listens for Mod+Enter on the dialog root, after the finders.
  NoteFinder stops plain Enter and sets `defaultPrevented`; modified Enter
  passes through and saves from any field. Both note edit paths ignore
  `isComposing`, so an IME confirmation never saves.
- The quick note already writes on every keystroke. Mod+Enter is a close
  gesture, not a second save path.

## Session: Commands in search
- A command's code is its identity. Labels are display text; the code is what
  the user types, what search matches and what runs. A duplicate or malformed
  code must fail at module load, not silently shadow another command.
- Command mode is the `:` prefix, consumed by the palette input,
  not a separate button. The one exception to command isolation is a bare
  **exact** code in normal search: it adds a Commands group above the other
  results and selects it first. Bare prefix matches stay out, or an ordinary
  word would turn into a command.
- The prefix parser must run before the search effect sees the value; the
  field keeps focus and the blue pill is only the visual state. Backspace on
  an empty command query exits the mode, and a pill close button gives the
  same path to mouse users.
- Adding a group above the others means shifting every index offset, not only
  the visual order: commands, then mini apps, then search hits. Miss one offset
  and `Enter` opens the row above or below the highlighted one.
- Close the palette and `await tick()` before running a command. The palette's
  close effect restores focus; without the wait, that restore steals focus
  from the dialog the command opens.
- `New note` is a root-layout capture surface, not the admin composer. It
  posts to the existing `/api/notes`, so it works on public routes; the admin
  layout listens for `notes:created` to insert the saved row when the notes
  timeline is mounted.
- The help dialog renders the command registry directly. A command added to
  `src/lib/commands.ts` appears in the Commands tab without another list.

## Session: Compact time tracker surfaces
- The running bar reads stored `comment` and `tags`, not the raw typed input;
  `splitTimeEntryHashtags` drops the hashtag position. Put the primary tag
  before the comment preview so it stays fixed while the comment truncates.
  Never use `TagChip` in the bar: it contains a link inside the bar's button
  and its padding changes the one-line height.
- The active timer card was a vertical stack at every width. Use a metadata row
  and a single main row on wide screens: timer, comment or edit field, actions.
  Stack below `md`; do not let the wide layout squeeze the comment to nothing.

## Session: Tag lookup and vim command trigger
- `#` in the palette is a separate tag mode backed by the cached tag cloud, not
  a text search. It shows no notes or mini apps, so `Enter` cannot open the
  wrong kind of row. Prefix filtering matches the composer's tag finder.
- Command mode is `:` alone. The colon is consumed immediately, so `:note` is
  the fast path and no Space is required. The bare exact-code group in normal
  search stays as the secondary discovery path.
- The tag page's `All` pill is a view, not a sixth content group: it stacks
  every section exactly as the page did before filtering. Keep it first and
  make it the fallback when the active group empties.

## Session: Tag finder in the New note modal
- The command modal is a note editor, so it mounts `TagFinder` like the
  composer and the edit dialog. Without it, typing `#` shows no tag choices and
  the modal looks like it ignores hashtags, even though the save path already
  parses a trailing run.
- `TagFinder` floats above the field. A modal panel with `overflow-y-auto`
  clips a floating menu, so the modal renders it in flow below the field with
  `inline`.

## Session: Hashtags anywhere in the text
- A tag counts at the start, middle or end of a line. `splitHashtags` scans
  every line and removes each `#tag` token. The old `splitTrailingHashtags`
  only walked back from the end, so `#asdas blablabla` stayed untagged while
  `blablabla #asdas` worked. That asymmetry was the bug.
- Keep the boundaries: the `#` must start the line or follow whitespace, and
  the token must end at whitespace or the line end. That keeps
  `url.com/#anchor`, `foo#bar`, `# Heading` and `## Heading` as prose.
- The save path and the tag finder must agree. `tagQueryAt` no longer requires
  the token to be at the end of the field; it checks that the token is
  complete and that non-whitespace after it does not continue the token.
- Lines that held only tags disappear; other blank lines stay. Collapse spaces
  only on lines that had a tag, so a note without hashtags keeps its exact
  formatting.
- Migration 38 replays the old parser. `splitTimeEntryHashtags` stays frozen
  for that replay; new time-entry saves use `splitHashtags`.

## Session: One note body for every surface
- CORRECTED LATER: the public index is a blog list and must keep its
  `excerpt()`. Do not put `NoteBody` on `/`. See "The public index is a blog
  list" below.
- The note body was hand-written three times (admin timeline, admin note page,
  public note page), plus a separate `excerpt()` list on the homepage. The
  three copies drifted from each other.
- Fold state moved out of `Timeline` into `src/lib/note-fold.svelte.ts`.
  `Timeline` mounts it; the collapsed map and the
  `ferm:collapsed-notes` key stay module-shared, the DOM refs stay per note.
  Call `loadOnce()` inside `$effect`, never at module or component init: a
  direct `localStorage` read breaks SSR.
- `linkHref` now takes `{ publicUi }`. Before, every inline pill on a public
  page pointed at `/admin/...`.
- `NoteBody` sets `picker={false}` on public tags. Otherwise a visitor could
  open the admin color modal from a published note.

## Session: The public index is a blog list
- I read "make the note rendering consistent" as "render the full body on `/`
  too" and replaced the homepage `excerpt()` with `NoteBody`. That is wrong.
  The public index is a blog list: title, or a 160-character excerpt when the
  note has no title, plus date, comment count and linked pills. It must not
  render the body, fold, tags or video.
- Consistency means the two note pages (`/notes/<id>` and
  `/admin/notes/<id>`) render the note the same way. The admin timeline and
  tag pages also use `NoteBody`; `/` does not.
- When a request says "consistent", check which surfaces the user means
  before moving a shared component onto a new one.

## Session: The fold stays on single note pages
- I left `variant="page"` unfolded, so `/notes/<id>` and `/admin/notes/<id>`
  rendered a different note than the admin list: no chevron, no collapse.
  That is a real inconsistency. The body now folds on every note surface:
  admin timeline, tag pages, admin note page, public note page.
- `variant` now changes only the title size and the cover cap. Nothing about
  the body.
- The fold renders only after the client measures the text, so a plain
  `curl` of `/notes/<id>` never contains the chevron. Check the hydrated DOM,
  not the SSR HTML, when the toggle "is missing".

## Session: Quick note opens in view, `e` edits
- `openModal()` used to force edit mode. It now picks the mode from the text:
  view when the note has content, edit when it is empty, so an empty note is
  never a dead "Nothing yet." screen.
- A single-letter shortcut inside a modal needs all of these guards, or it
  steals keystrokes: open flag, current mode, no modifier, no key repeat, no
  focused `INPUT`/`TEXTAREA`/`SELECT`/contenteditable, and no other
  `[role="dialog"]` on screen. The quick note and the search palette share
  z-50, so the last check is not theoretical.
- The backdrop `onkeydown` and the `svelte:window` handler both call
  `onKeydown`. Making it return "consumed" and calling `stopPropagation()` in
  the backdrop keeps one press from switching modes twice; the window handler
  also returns early on `defaultPrevented`.
- Focusing the textarea on switch is not enough: without
  `setSelectionRange(end, end)` a long note opens with the caret at position 0
  and the scroll at the top.

## Session: Escape for every dialog
- The quote Logs modal did not close on Escape because its `onkeydown` sits on
  the dialog element and nothing focused that element: the key went to the
  button that opened it, then to `window`, where no one listened. Same hole in
  every modal that does not focus itself.
- Svelte 5 delegates `keydown` to the document. A synthetic
  `dispatchEvent(new KeyboardEvent('keydown', …))` must use `bubbles: true`,
  or the dialog's own handler never runs. The first attempt used
  `bubbles: false` and appeared to do nothing.
- The root layout now does two things: focus a newly mounted dialog (keeps Tab
  and Escape natural), and replay Escape into the topmost dialog when focus is
  outside it. Replays are tagged in a `WeakSet`; a `document` keydown listener
  stops them before the window listeners (search palette, admin settings) see
  the key twice.
- `topDialog()` sorts by computed `z-index` and then DOM order, skips hidden
  boxes, and skips `data-escape="ignore"`. That attribute is the only opt-out;
  `RestoreOverlay` uses it while a restore runs.
- A dev `console.warn` for an unhandled replay was useless: most modals close
  without `preventDefault()`, so it fired on success too. Removed.

## Session: Task images, public tags and the published pill
- Schema 42 adds `todo_item_photos`, shaped like `note_photos`. The smoke
  script hard-codes the expected schema version, so it must move with
  `LATEST_SCHEMA_VERSION`; the run failed with "did not register an active v41
  journal" until the script said 42.
- The task image cannot ride on the create request: the photo row needs the
  item id. Create first, then `POST /api/todo/items/<id>/photo`. A failed
  upload must not delete the task.
- Every `TodoItem` payload now carries `photoId: null`, which changed four
  golden API checks. That is the intended diff, not a regression.
- Public tag data needs its own query. `listTagCounts` counts to-dos,
  principles and time entries too, so the homepage map would leak private
  counts; `listPublicTagCounts` joins `notes` and filters `published = 1`.
- `/tags/<tag>` used to be a 307 redirect to `/admin/tags/<tag>`. Removing
  that `+page.ts` and adding `+page.server.ts` is the whole change of route
  type; SvelteKit prefers the server load.
- The `/api/notes` route can take ~10 s on a cold journal because
  `ensureIndexed()` loads the embedding model. A UI check that waits 3 s after
  clicking the Published pill sees the old list and looks like a broken
  filter; wait for the response, not a fixed short timeout.
- `getByRole('button', { name: /^Add/ })` matches the icon-only group button
  first in `TodoTab`; select the fixed bottom bar button by its text instead.
- Soft tint pairs are not a toggle state. The Published pill first used
  `emerald-50` vs `emerald-100`; both read as the same pill, so the user could
  not tell the filter was on. A pressed filter needs a shape change the eye
  catches without comparing: a solid `emerald-600` fill, white text and a
  leading `Check` icon, against a white muted outline when off.
- The notes header's `Copy all` button is gone. Copying the loaded page is not
  a journal action: it copied an arbitrary slice of the timeline, and every
  note already has `Copy to clipboard` in its own ⋮ menu.

## Session: One metadata row per note card
- The timeline card had three competing meta zones: a left column (star,
  `Public`, time), a separate bottom-right `edited` row, and the comment pill plus ⋮
  inline after the text. A short note still needed three chrome rows, and the
  body started at a different x offset than the card's date. One header row now
  carries star, time, `Public`, `edited` on the left and comments + ⋮ on the
  right; the body spans the full card width under it.
- `edited` belonged to the row renderer (`NoteBody`), so every surface that
  reused it inherited a separate bottom line. It is timeline metadata now:
  `NoteBody` renders title, body, links, tags and video only. The single-note
  pages already print `· edited` in their own date row.
- Removing a used-in-template prop (`lang` in `NoteBody`) is a compile risk in
  runes mode. Keep the optional prop in the Props type for callers, drop it
  from the `$props()` destructure.

## Session: Stop the timer at the click, not at the reply
- `stop()` awaited `/api/time-tracker/stop` before touching `running`, so the
  interval kept moving `now` and the big counter grew during the round trip,
  then jumped back. The end of work is the click time.
- The store now records `pendingStopAt = Date.now()` before the fetch and
  `elapsedMs` reads that instant while it is set. `#tick` returns early, so no
  chime fires mid-request and `now` does not advance. A failed request clears
  `pendingStopAt`, and the interval (never cleared) resumes live counting.
- Anything that shows a live duration must use `elapsedMs` or the same
  `pendingStopAt ?? now` pair, or it keeps counting through the freeze.

## Session: Print pages need a script-src for their button
- A printable page served with `default-src 'none'; style-src 'unsafe-inline'`
  blocks the inline `onclick="window.print()"` on its Print button: inline
  event handlers fall back to `default-src`, so the button does nothing. The
  stock print page carried that CSP. A print route must add
  `script-src 'unsafe-inline'`; the note print page does, and the stock route
  now does too.
- The shared print shell keeps the `.bar` in print and hides only its button,
  so the title still prints. Hiding the whole bar loses the heading on paper.

## Session: A backup with no read is not sync
- The quick note backed up to `quick_note` with `PUT /api/quick-note` but never
  called `GET`, so a second device (phone over tailnet) opened an empty local
  scratchpad while the text sat on the server. A one-way backup looks like sync
  in the UI and is not: every backup path needs a read path.
- The read is an explicit **Fetch** button, never a side effect of open, close
  or typing. It adopts the server copy only when the local note is empty; a
  different non-empty local note opens `ConfirmDialog` first, because a silent
  pull would delete text this device never uploaded.
- While the confirmation is open, the quick note's window keydown must not
  treat `Escape` as "close the modal": cancel the replace instead, or the
  warning disappears with the note behind it.
# Session: Full-screen note capture
- Keep one note-creation surface for commands, shortcuts and mini apps. Persist
  its text and optional date in session storage so closing the editor does not
  erase a draft.
- The mini-app FAB dot is a shared status surface: timer chiming takes
  priority, then an unsaved note draft, then a running timer.
- When removing a fixed bottom bar, clear `--composer-h` on unmount. Otherwise
  the next route can keep stale bottom padding.

## Session: Unsaved drafts need their own table and a version check
- A draft is not a saved edit. Store it in `editor_drafts`, keyed by
  `kind` + `item_id`, with `base` (the saved item when the edit began) and
  `values` (the unsaved fields). Saving or deleting the item removes the row;
  `GET /api/drafts` never touches `notes`, `principles` or `todo_items`.
- Two devices must not overwrite each other. Every `PUT` and `DELETE` carries
  `expectedVersion`; a mismatch returns `409` with the competing draft, and the
  client asks Keep mine / Use other draft. A draft from the same browser id is
  offline continuation, not a conflict.
- A save can race its own debounced `PUT`. Chain the `DELETE` after the item's
  write chain and read the version the write produced, or a late `PUT`
  recreates the draft the save just cleared.

## Session: An applied migration is history, even in the same work session
- Migration 48 (`editor-drafts`) had already run on the active journal before I
  added a `device` column to its `CREATE TABLE`. Editing it changed nothing:
  `schema_migrations` already listed v48, so the new column never appeared and
  the live API returned 400 for every draft with a `device`.
- The fix was migration 49 (`ALTER TABLE editor_drafts ADD COLUMN device`).
  `db:migrate:all` then applied it. Never edit a migration that has run on any
  journal, even one you wrote minutes ago; add the next number.
- The smoke fixture creates a fresh journal and runs every migration, so it
  cannot catch a column missing from an old journal. Check the live journal
  schema (`pragma table_info`) when an API rejects a field that the code
  clearly sends.

## Session: Dev-mode DOM is SSR HTML until hydration finishes
- After a full navigation the browser shows the server-rendered HTML first. A
  check that reads the editor value right after `networkidle` can see the saved
  content and miss the draft that hydration restores a moment later. Wait for
  an app-owned signal (a `Draft` pill, a console marker) before asserting.
- HMR hides the same race: the component re-runs in the old page instantly, so
  a test that passes after an edit can still fail on the next cold reload. Test
  the cold path with cache-busting URLs and a short page-side delay.

## Session: Never hot-load a migration into the running dev server
- I added migration 50 to `migrations.ts` while `pnpm dev` was open. Vite
  reloaded the server module, the next request opened the live journal, and the
  app started the migration in place. SQLite returned `disk I/O error`, the
  store cached the failure, and every request returned 503 until the process
  restarted.
- The live journal and all four rotating backups still held the same 73 notes
  (newest created 4 Dec 23:42). The 0-byte `-wal` was already empty before the
  restart. The failure blocked new saves; it did not delete committed rows.
- A migration edit is a schema change, not a code edit. Stop the dev server,
  add the migration, run `pnpm run db:migrate:all`, then start the app. See the
  "Database schema changes" rules in `AGENTS.md`.
- The dev server now refuses to open a journal older than
  `LATEST_SCHEMA_VERSION`, so this mistake returns an actionable error instead
  of touching the live file.
- On `disk I/O error`: stop the server first. Copy `journal.db` and
  `journal.db-wal` aside and test the copy. Do not start a second process or run
  `VACUUM` against the live file while the old process is still open.

## Session: A stripped hashtag needs a second copy to keep its position
- `splitHashtags` removes every `#tag` from the saved `content` and stores it
  in `note_tags`. Rebuilding the editor text from `content` with
  `withTrailingHashtags` moved a tag typed after blank lines onto the last
  paragraph's line; a mid-text tag moved to the end.
- Migration 51 adds `notes.raw_content`: the text exactly as typed. The editor
  reads `raw_content`; display, search and export keep reading `content`.
  Saving writes both. Old notes have no raw text and fall back to a trailing
  run.
- Removing a tag chip must also remove its token from `raw_content`, or the
  tag comes back on the next edit. `removeHashtagToken` keeps every other line
  and blank line.
- `withTrailingHashtags` now puts the fallback run on its own line, never on
  the last paragraph.

## Session: Note icons
- The icon is one optional emoji, so it belongs in its own `notes.icon` column
  (migration 53), not in `content` or `title`. Search, export and the hashtag
  splitter stay untouched.
- The API normalizes the value (`normalizeIcon`): control characters, angle
  brackets and anything beyond 16 code points are dropped, and a value that is
  not made of emoji code points (including modifiers, ZWJ and regional
  indicators) becomes empty. The picker only sends one emoji, but the route is
  the trust boundary.
- A flag-only PATCH must include `icon` in the condition that skips the
  content rewrite. Otherwise changing the icon alone returns "empty note".
- Add the icon to the draft base and values. `NoteEditorPage` compares against
  that base to decide whether Save is enabled; without it, picking an icon
  alone leaves Save disabled.
- Escape must close the picker before the editor: the page and the two modal
  forms each check `iconPickerOpen` first, so one Escape never discards the
  draft.
- Render the icon conditionally. An empty icon must add no markup, or the
  smoke baseline changes for every note.

## Session: The notes page must not call a pager method through the context
- `+page.svelte` called `ctx.notes.applyPage(data, key)`. A hot-reloaded layout
  without that method made the page throw `n.applyPage is not a function`; the
  page and the shell can update at different times under HMR.
- The layout owns the pager, so it must merge the route load itself: watch
  `page.route.id === '/admin/notes'` and pass `page.data` to `pager.applyPage`.
  The page then only reads the notes it renders. Never expose a method through
  the context for a child to call back into the owner.
- `applyPage` reads and writes the pager `$state`. Calling it from an `$effect`
  without `untrack` re-runs the effect forever and ends in
  `effect_update_depth_exceeded`. Read `page.data` in the effect, then wrap the
  call in `untrack`. The page still updates because it reads `pager.notes`.

## Session: A bare data attribute reads as an empty string
- The note Contents index did nothing because the link was
  `<a data-note-heading ...>` with no value. `event.preventDefault()` ran
  first, then `link.dataset.noteHeading` returned `''`, and `openHeading('')`
  returned at its empty-id guard. The native anchor jump was already
  suppressed, so the click looked dead.
- Always bind the value: `data-note-heading={heading.id}`. Keep a fallback to
  `link.hash` so a missing dataset never kills the jump again.
- Read the id before calling `preventDefault()`, and return early on modified
  clicks (`metaKey`, `ctrlKey`, `shiftKey`, `altKey`, non-zero `button`). The
  default then opens the hash URL in a new tab, and `openHash` scrolls it.

## Session: A dependency advisory needs a global override, not a scoped one
- `overrides: "kdbxweb>@xmldom/xmldom": "^0.8.15"` only fixes the kdbxweb path.
  `epubjs` keeps its own `@xmldom/xmldom@0.7.13`, so `pnpm why` reports two
  versions and the advisories stay. Use `"@xmldom/xmldom": "^0.8.15"` to force
  one version everywhere.
- `@xmldom/xmldom` 0.8 collections are not iterable. epubjs 0.3.93 uses indexed
  access and its own `qsa`/`qsl`, so it survives, but a `for...of` over a
  NodeList breaks under the override.
- `pnpm install` exits non-zero with `ERR_PNPM_IGNORED_BUILDS` (core-js,
  es5-ext) on this repo. It reproduces on `HEAD` in a clean temp directory, so
  it is not caused by the override, and linking still completes.

## Session: Resetting the agent chat clears two different stores
- The transcript lives in the browser (`fermentario.agent-chat.v1:<journalId>`),
  while the resumable conversation lives in the CLI's own session store on the
  server. A reset must handle both: capture the session ids before clearing the
  browser state, or the server session can never be deleted.
- Abort the running answer and await the send promise before requesting the
  deletion. The route refuses to delete while an answer is running, and the
  client abort settles before the server child process closes. Retry once or
  twice on `429`.
- `ConfirmDialog` is `z-50` by default and the agent chat modal is `z-[60]`.
  Pass `topmost` or the confirmation opens behind the chat.
- Delete OpenCode sessions from the same `cwd` the chat used (`tmpdir()`),
  because OpenCode scopes sessions by project directory.

## Session: Minimizing the agent chat must not unmount it
- Closing the chat used to unmount `AgentChatModal`, and its `onMount` cleanup
  aborted the request. The stream lives in the component closure, so keeping
  the answer alive means keeping the component mounted. Gate only the markup
  with `{#if open}`; the script and the fetch keep running.
- Mounting the modal unconditionally changes the SSR comment markers and breaks
  the web smoke baseline. Keep a `mounted` flag that turns true on the first
  open, so the initial HTML is unchanged.
- The mini-app dot and the `Running` badge read shared state. Mirror `busy` into
  `miniApps.agentChatActive`, because a minimized component still owns the
  request.
- Once closing minimizes, the send button must become a stop control; otherwise
  the user has no way to cancel the answer.

## Session: OpenCode hides its real failure in a stdout event
- A failed agent run exits non-zero with empty stderr. The provider error
  (`provider.free-limit`, `provider.go-access`, …) arrives on stdout as a JSON
  `error` event. If the parser ignores it, the chat shows only
  `The agent could not answer.` Parse `event.error.message` for OpenCode and
  `message`/`error.message` for Codex, emit it as an SSE `error`, and do not
  emit a second generic error on close.
- The legacy `permissions` array with a full deny rule (`action: '*'`,
  `effect: 'deny'`) makes OpenCode report a free-tier usage limit instead of
  running the question. The canonical `permission` object
  (`{ '*': 'deny', tool_name: 'allow' }`) works and still isolates the agent.
- `adapter-node` builds `url.origin` with the `https` protocol by default when
  `ORIGIN` or `PROTOCOL_HEADER` is not set, even though its listener is plain
  HTTP. The agent chat's self-call then failed with
  `ERR_SSL_WRONG_VERSION_NUMBER`. Use `http://${url.host}` for internal
  requests and for the capability origin check.

## Session: The screen lock must work without a password
- A journal with no screen password must still lock. A password is an option,
  not a requirement: without one the lock screen shows one Unlock button.
- Removing the gate from `screenLock.lock()` is not enough. `LockScreen` used
  to release itself on mount when the journal had no password, so the lock
  never stayed visible. Render the no-password button from the same status.
- Keep the status request in `lock()`. If it fails, the client cannot know
  whether a password exists, and the lock could strand the app.
- A command can stay listed and run nowhere: `CommandDef.disabled` dims it in
  the palette. Check the same condition in `runCommand` and in the command's
  own `run`, because the palette is not guaranteed to be the only caller.

## Session: Agent Chat is a terminal agent, not a read-only assistant
- “The request is too large” was the app's own 250 KB limit. The browser sent
  the full transcript on every turn, including long assistant answers, even
  when the CLI session already held that conversation. Normally resume with the
  session ID alone; send a bounded seed history on new sessions. The one
  exception is legacy OpenCode sessions that refer to the removed `fermentario`
  agent: keep a compact recovery seed available so the browser can retry in a
  new session without losing the visible conversation.
- The MCP tool returned the same payload in `content` and `structuredContent`.
  That doubled every API result. Send the text once; structured data is
  optional.
- Terminal parity means the project directory, the user's normal config, and
  write access. `cwd: tmpdir()` and a deny-all permission object made the agent
  unable to read files or change notes. Run in `process.cwd()`, add the
  Fermentario read tools to the existing MCP servers, and let shell and edit
  tools work. Codex needs `--sandbox workspace-write` and network access.
- A coding answer needs more than 90 s. Use a 20-minute limit with SIGKILL
  fallback, and a larger per-line cap, because one tool result can be large.
- A provider quota error (`Free usage limit reached`) looks like a data error
  from the UI. Forward the CLI's real error message.
- Chat answers arrive as Markdown. Reuse MarkdownIt with `html: false` and the
  strict link allowlist; `{@html}` is then safe without a sanitizer. Tailwind
  preflight strips list, heading and code styles, so a `.chat-markdown` block
  must restore them. The concise-answer request belongs at the end of every
  prompt, next to the question, where the model reads it last.
- Harness model lists should come from the installed CLI, not a baked-in
  provider list. Keep only the active harness's model catalog in the modal
  response, cache it briefly, validate saved selections against it, and pass
  the model as an argv item for both new and resumed sessions. An empty model
  selection means “use this CLI's configured default.”
- A contextual letter shortcut must stay inside the open action sheet. Keep
  its key and help entry in `src/lib/shortcuts.ts`, show a `Kbd` hint beside
  the action, ignore modifiers/repeats/editable targets, and stop propagation
  so a page-level shortcut cannot run the same key as well.
- Reuse one task action-sheet component on list and single-task pages. Pass
  optional actions so the detail view omits “Open details” but keeps Edit and
  confirms Delete.
- Hide a note's contents index when it has only one heading. Count the full
  nested heading tree, not only the root list; one top-level heading can still
  have several useful subsections.
- Standalone admin utility pages such as Heatmaps and Tags should opt out of
  the admin shell in the shared layout. Their own page header and back link
  replace the app header; keep the urgent-task strip hidden there too.
- Keep the admin note-view `B` shortcut on the view route only. Use the same
  `/admin/notes` destination as the visible All notes link, and show its `Kbd`
  hint beside that link.
- When adding fields to durable tag metadata, keep color-only writes compatible
  and make restore queries tolerate older backups that do not have the new
  column.

## Session: Local database backups
- Keep backup settings and the last successful automatic-backup time in the
  registry, not in the journal being exported or restored.
- Backups contain private journal data. Create them in an owner-only directory,
  set file permissions to owner-only, and tell the user that local snapshots
  are not encrypted.
- A retention setting deletes old files. Confirm a lower limit in the UI, then
  apply the bounded value on the server and use one retention path for manual,
  automatic and migration snapshots.
- A scheduler must use persisted success time so a restart does not trigger
  duplicate snapshots; automatic work stays opt-in and retries failures with
  a delay instead of logging once per timer tick.
- Give test queries an explicit row type when the SQLite wrapper returns
  `unknown`; runtime assertions do not make an untyped result safe to access.

## Session: Note references use a distinct soft highlight
- Style inline `[[id]]` links and linked-entry pills with the same semantic
  reference class. Keep their soft theme-aware color distinct from hashtag chips.

## Session: Saved note highlights in lists
- Admin list rows need the same saved text anchors as the full note page.
  Opt in to those anchors on admin list requests, batch them by note ID, and
  keep them out of public note responses.

## Saved highlights follow note navigation
- SvelteKit can reuse the `[id]` page and its `NoteBody` during client-side
  navigation. Fetch highlights in an effect keyed by `note.id`, clear the
  previous note's marks, abort stale requests in cleanup, and apply new marks
  after `tick()`. An `onMount` request only loads the first note.

## Session: Note links to headings
- Reuse the heading renderer's duplicate-safe slug for `[[uuid#heading-id]]`
  links. Parse the optional fragment everywhere note links render or resolve,
  including backlinks, while leaving plain `[[uuid]]` behavior unchanged.

## New-task drafts key on the destination group
- A task that does not exist yet has no draft item ID. Store its draft under
  the synthetic `task` ID `new:<groupId>` and let `PUT /api/drafts` validate
  the group instead of a `todo_items` row for that prefix. No migration is
  needed: `item_id` is free text and the kind already allows `task`.
- Reopening the editor must not reset fields. Load the draft on open, persist
  on input, clear on create or explicit discard, and clear the per-group draft
  when the group is deleted.
- Keep optional YouTube and image fields in one collapsed Details section.
  Toggling it must preserve their values and use the shared slide and chevron
  motion from the note editor.

## Task action menus keep a stable selected item
- Closing an action menu clears the parent selection. Pass the selected item
  into its callback before closing instead of reading a template-derived
  selection afterward; otherwise an action can receive `null` and fail on
  `.id`.
- If a Svelte event handler needs that item, wrap the call in an arrow function;
  a direct handler reference receives the browser event instead.

## Offline note copies use an explicit journal-scoped pack
- Keep API responses network-only. Store only the selected note and comment
  records in IndexedDB, with the journal ID in every key and record.
- Build each group from IDs, then deduplicate the union before fetching. Fetch
  ten normal notes without timeline mode: timeline mode pages note/comment
  events, not ten notes.
- Offline page loads must catch both rejected requests and server errors, then
  render cached data without write controls. Keep a cached copy even when a
  refresh fails; report partial packs instead of replacing the last good copy.

## Writing notes preserve all note fields on restore
- When a note type adds metadata to `notes`, copy every relevant field in the
  restore `INSERT … SELECT`, including existing fields such as `title`. Test
  both the new kind and its title after restore; a type-only assertion missed
  the lost fallback title.
- Regenerate the web smoke baseline only after the restore assertion passes, then
  review the contract changes before running the final gates.

## Restoring a listed backup
- Open a journal-owned backup read-only and pass it through the same validator
  and transactional restore core as an uploaded database. Do not route backup
  bytes through the browser just to upload them again.
- Store restore-use metadata outside the journal being replaced. A marker inside
  the restored database would revert or disappear when an older snapshot is
  applied.
- Once the restore transaction commits, report it as complete even if the
  follow-up marker or refresh event fails; surface that follow-up as a warning,
  not “nothing changed.”

## Writing list titles must be checked at the API
- Keep the generated first-paragraph title concise in both the API response and
  the list. When the title limit changes, recognize older generated values and
  display them with the current limit instead of leaving long stored titles.
- Verify the blank-title API response, the explicit-title case, and legacy title
  matching; a font-size change does not shorten the stored title text.
- In Svelte, place `{@const}` directly inside its owning block (such as
  `{#each}`), not inside a nested element.

## A third note kind needs the row mapper, not a migration
- `notes.kind` is free `TEXT` with no `CHECK`, so a new kind value needs no
  migration. It does need `rowToNote` to map the new value explicitly; an
  unmapped value silently falls back to `note`.
- A kind change is a flags-only PATCH beside `title`: validate the kind once,
  apply it in both the flags path and the content path, and leave title,
  content, and tags untouched. Thread the value through the editor draft base
  and values, or the draft sync will treat it as unchanged.
- Give essay smoke notes fixed, distinct `created_at` values. Two notes in the
  same millisecond order by id and make the baseline flaky.

## Timeline filters must ride the pager, not the loaded page
- The Published and Important pills work through the URL, the route load, and
  `NotePager.applyPage`/`request`. A new timeline filter must join that same
  path — page key, merge filter, and load-more query — or pagination and
  background sync will quietly drop it.
- The timeline query unions notes and comments. A parent-note filter such as
  kind must bind its placeholders in both branches, in textual order, or the
  parameter count drifts by branch.
- Treat "all values selected" as no filter at every layer (URL, API, pager),
  and treat an invalid-only filter value as no filter. An empty selection
  must never become a query that hides everything.

## Dev is the only runtime
- This app runs only on the local dev server, for local consumption. It never
  runs in production mode, so `import.meta.env.PROD` guards silently disable
  features: the Telegram reminder scheduler sat behind one and never sent
  the morning message, while the on-demand test send kept working.
- Start background timers unconditionally, but keep one timer across dev
  module reloads with a `globalThis` flag. A flag alone is not enough: the
  old interval keeps running the old module's code. Store the timer handle
  globally and clear-and-replace it on re-import, or edits to the reminder
  message never reach the running dev server.
- Telegram HTML messages must escape titles and URLs before building links,
  and the link footer must point at the running app URL.

## Seed the Ask modal with a one-shot prompt
- The Ask modal stays mounted after its first open, so a passage prompt passed
  through `miniApps` must carry an id and be consumed once; keeping it would
  replay the old prompt on every later open. Opening Ask from the mini-app
  picker clears any pending seed.
- Build the seed from the reader's current chapter and the selected excerpt,
  then clear the reader selection before opening the modal so the toolbar does
  not stay behind it.

## Reader background work must stay invisible when offline
- The admin layout stays mounted under `/admin/book/[id]`, but the EPUB reader
  owns the viewport. Gate shell fetches, trading timers and holdings refreshes
  on the reader route so background failures cannot cover or toast over the book.
- Background loads such as featured notes must not use `loading.track`: the
  global `NavigationLoader` then blurs the whole page when a connection drops.
  Skip the fetch when offline, read the offline copy, and suppress toasts while
  disconnected. Keep a reader-route guard in `NavigationLoader` as a safety net.
- The reader's hidden-chrome choice is a device preference, like text scale:
  store it in `localStorage` (`ferm:reader-chrome`) under one setter and load it
  before the first render, so a reload restores the bare reading view.
- Closing the Ask dialog keeps its request running, but the reader hid the
  mini-app FAB, so the answer had no way back. Keep an Ask control in the reader
  chrome (and beside the eye when an answer is active or unread) to reopen the
  same conversation.

## Renaming a section is not the same as dropping its storage key
- The Slogan collapsible became Mantra, but its `localStorage` key stayed
  `ferm:slogan-collapsed`, so the saved collapsed choice survived the rename.
  Rename the visible label freely; keep the storage key unless you also
  migrate it.
- Removing a config field needs no migration when its column is nullable and
  dormant: stop reading and writing it, keep restore copying it, and old
  backups keep working.
- Reminder messages link to the running dev URL (`FERMENTARIO_PUBLIC_URL`,
  default the Tailscale dev address) so the phone tap lands on the live app.

## Tab-switch reloads come from Vite's dev client, not the reader
- When the page is hidden on mobile, the browser can close the Vite HMR
  WebSocket. On `vite:ws:disconnect`, the client waits until the tab is visible,
  pings `/@vite/ping`, and calls `location.reload()` when the dev server is
  still alive. This happens on every route, so never diagnose it from one
  screen (for example epub.js memory pressure) alone.
- It is not a hydration failure: hydration runs once on a fresh document, and
  a reload creates a new document. The fix is a dev-server/HMR policy, not
  app state. Keep device preferences in `localStorage` so they survive both
  causes.

## Reader chrome must overlay, never reserve a command row
- Reserving the chrome row plus the status area in the reader wrapper left a
  large white band at the top, even when only the small eye button remained.
  The book wrapper keeps only `env(safe-area-inset-top)` (if any); the full
  command row and the hidden-chrome eye button are `absolute` at the top so
  the page starts at the top and the controls float over it.
- Keep the `h-full` height chain intact in the reader wrapper or epub.js
  measures zero height and renders nothing. The drawer still clears the chrome
  and safe area because it is a full-height overlay panel.
- Use `calc(env(safe-area-inset-top) + 1.5rem)` for controls, not
  `max(0.5rem, env(...))`: the max form sits flush at the safe-area edge on
  iOS, where the top glass still softens the buttons. In Tailwind arbitrary
  values write the `+` with underscores
  (`top-[calc(env(safe-area-inset-top)_+_1.5rem)]`); without them the class
  emits invalid CSS and the offset is ignored.
- iOS top glass extends below the safe-area boundary, so `env(...)` alone or a
  tiny offset still leaves the top of controls blurred. Add a real extra
  margin: pages use `env(...) + 1.5rem`, reader controls `env(...) + 1.5rem`.
- The same `calc(env(safe-area-inset-top) + <gap>)` padding applies to every
  page top and fixed top control in the whole app (notes, tags, heatmaps,
  library, tracker, admin shell, fullscreen exit button, offline banner), not
  only the reader.

## In-book search stays local
- The reader's Search action scans the EPUB spine locally, case-insensitively,
  with `section.load(book.load)` for sections not rendered yet. Do not add a
  server endpoint for this: the bytes already live in the browser.
- Build a CFI for every match from the section's own document
  (`section.cfiFromRange`), show an excerpt and TOC chapter, and navigate by
  displaying that CFI. Keep the result cap and yield between sections so a
  long book does not freeze the phone. Bump a task token on each submit and
  unmount so an older scan cannot replace newer results.
- Join consecutive inline text nodes in the same block before matching;
  searching one text node at a time misses phrases split by inline markup.

## Reader drawer owns the screen
- The drawer painted over the floating chrome anyway; reserving
  `safe-area + 4.5rem` left a large blank strip at the top. Start the drawer
  at `safe-area + 0.75rem` and let its header carry the close button.
- The prev/next chapter pills had the same z-index as the drawer and stayed
  visible over the TOC and notes list. Gate them on `!panel` as well as
  `!selection && !editing`.

## Marks rail and question marks
- Highlights, notes, and passages sent to Ask are all rows in `book_notes`.
  Store the kind in the existing `color` column (`amber`, `orange`, `violet`),
  so no migration is needed and old amber rows still read as highlights or
  notes from their note text.
- Asking from the selection toolbar must POST the mark before/while opening
  Ask; the passage has to remain marked when the dialog is closed.
- The rail needs the whole book's marks, not only the drawer's first page:
  fetch all note pages with the cursor and keep a separate `bookMarks` list.
  Positions come from `locations.percentageFromCfi` once ready and fall back
  to `EpubCFI.spinePos` while locations generate.
- `epub.js` paints marks through SVG attributes; use the kind colour as `fill`.
  Keep `drawnIds` to avoid re-adding the same annotation when the full mark
  list and paged drawer overlap.
- The rail track is inset below the top chrome and above the bottom chapter
  pills. A full-viewport track puts marks near 0% underneath the blurred
  controls and iOS status glass, where they look smeared and cannot be
  tapped. Position marks inside the inset track.
- The expanded rail should become a full-height drawer like the TOC, not a
  partial overlay over the text. Use a scrollable list of wide mark rows with
  each mark's kind, chapter, excerpt and percentage instead of placing rows
  on a compressed vertical map. Include an explicit close button and keep a
  live “You are here” meter tied to the active CFI/whole-book percentage.
- A tick tap should open that drawer first, never navigate immediately. Only
  a second action on a full row should jump to the selected mark. Anchor the
  desktop drawer on the same left side as the rail so the expanded context
  grows from where the user started.
- Keep the drawer's slide/fade duration enabled on desktop too. A conditional
  zero duration and full starting opacity made the left-side panel appear
  instantly even though mobile had a transition.
- Long-press expansion needs `-webkit-touch-callout: none`, pointer movement
  cancellation, and a one-gesture click suppressor; otherwise the long press
  immediately jumps to whichever tick sits under the finger. Taps inside the
  book iframe do not bubble to the parent window, so also collapse the
  expanded rail in the existing iframe touch/click handlers.

## Note contents stay reachable while reading
- Observe the original contents index with `IntersectionObserver`. Show the
  fixed heading strip only after the index has passed above the viewport; do
  not show it merely because the index starts below the viewport.
- Keep the fixed index compact and horizontally scrollable, and animate it
  with the shared 180 ms `slide` motion. Its close action suppresses it until
  the original index intersects again, so it does not reappear on every
  scroll callback after the reader dismisses it.
- Tapping the sticky index should open a centered, nearly full-height modal,
  not replace the page or stretch edge-to-edge. Keep safe-area-aware margins,
  animate the panel vertically with `slide`, and scroll the heading list
  inside the panel.
- Reuse the inline index's recursive heading snippet inside the modal so
  parent headings retain their collapse controls and saved collapsed state.
  Delegate modal heading-link clicks separately; the existing click listener
  is attached only to the inline index.

## Long-press the mini-app button for Ask
- Preserve the existing short-tap behavior: it opens the app picker. A held
  press on the floating button should open Ask directly, cancel when the
  pointer moves (so scrolling does not trigger Ask), suppress the synthetic
  click after the hold, and disable the browser context-menu callout.
- Register current note context only for a mounted admin note page. Seed Ask
  with the note id and title plus a bounded excerpt; clear the context when
  that page unmounts so the next hold cannot target a stale note.

## Keep the note fold control in the actions row
- On the admin single-note page, the fold chevron/Expand control sat on its
  own line below the ellipsis action. Pass the page toolbar into `NoteBody`
  and render the fold control at its left, with note actions at the right.
  Keep the existing standalone fold-control position on list and public
  surfaces that do not pass a toolbar.

## Mark the most recently opened EPUB
- Use the persisted `lastReadAt` value to choose one book for the `Last opened`
  pill. Ignore zero timestamps so a newly uploaded, never-read book does not
  take the badge. Reuse the mini-app modal's amber latest-used pill style.
- Check component imports after editing modal controls: a duplicated icon
  import stops Vite compilation before the page can render. Run `pnpm run
  check` after fixing compile errors, and resolve Svelte warnings as well.

## Section bar stays one scrollable line
- Businesses and Stocks used to render in a separate right-aligned group,
  under the reorderable pills on mobile and pushed to the right on desktop.
  That stacked a second line and broke the single-row navigation.
- Render the fixed sections after the reorderable ones inside the same
  `overflow-x-auto` row at every width. Keep drag targets limited to
  reorderable ids; fixed pills never join the persisted order.

## Mobile page side padding is the same everywhere
- The public homepage used `px-6` on phones while the admin shell, library and
  time tracker used `px-2` below `sm`. On a phone that squeezed cards and
  controls against the screen edge and broke continuity between routes.
- Keep `px-6` (1.5rem) on every page wrapper at all widths; do not add a
  smaller mobile padding override.

## Loading must not block readable content
- The pre-hydration `#boot-loader` and `NavigationLoader` used a full-screen
  blur and blocking backdrop for every tracked request. On an iOS PWA resume,
  hydration could take seconds and covered the SSR content with a centred
  `Loading…` pill; even ordinary page loads and saves blocked the whole app.
- Use a thin `pointer-events-none` progress bar at the top instead. Keep the
  static loader markup in `app.html` so the SSR snapshot stays stable, and
  override its inline styles from `app.css` with a more specific selector
  (`html #boot-loader`) loaded later. `NavigationLoader` removes it on mount
  and renders the same bar for `navigating` and `loading.track()` waits.
- Full-screen blocking overlays are only for explicit modal tasks such as a
  restore or the lock screen. Never cover reading or usable content for a
  request that can finish alongside it.
