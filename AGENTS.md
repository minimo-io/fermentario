# General Guidelines

## Style
- Use ASD-STE100 Simplified Technical English (STE) for your answers.
- Be succinct: Answer directly. Skip greetings, sign-offs, restating the request, and narrative walkthroughs of what you did. Give the shortest explanation that fully answers unless I ask for more detail. This applies to prose only; code, commands, and data output aren't trimmed for length.
- Active voice. Address the reader directly ("you").
- Keep necessary technical terms, but explain them briefly on first use.
- State actions, constraints, scope, and expected results explicitly.
- Cut filler, hedging, jargon, and repetition.
- If precision and natural phrasing conflict, precision wins.
- Collapse/expand toggles must share one motion: content uses Svelte `slide`
  with `motionMs(180)`, and the chevron rotates over 200 ms with
  `motion-reduce:transition-none`. Follow the Holdings/Stock status pattern.
  Do not add a toggle without it. Text truncation folds are the only exception.

## Shortcuts
- Every keyboard shortcut lives in `src/lib/shortcuts.ts`. Add or change it
  there in the same change that wires it, so the help dialog always lists the
  real shortcuts. Mini app shortcuts also carry a `shortcut` field in
  `src/lib/mini-apps.svelte.ts`.

## Testing effort
- For small changes — CSS, Tailwind classes, markup, copy, icons, docs — do not
  run `pnpm run check`, `pnpm run build`, `pnpm test`, or browser automation.
  Make the edit and stop.
- Run the four gates only for server/API, database or data handling, routing,
  build config changes, or when the user explicitly asks.
- Never start Chromium, Playwright, or screenshots just to verify a UI tweak.
- If a change is ambiguous, ask before running an expensive command.

## Process
- Never suggest to commit or push. The user alone gives that order.
- Keep the user's local dev server running in a detached background process,
  outside the shell tool's timeout management. Start it with `nohup`, redirect
  stdin and logs away from the tool session, and background it. Do not launch a
  long-lived dev server with a finite tool timeout. Do not stop or restart the
  user's dev server unless the task requires it; if you stop it for a required
  migration, restart it detached and verify the port is listening.
- When the user asks for the URL of the dev server, give the Tailscale IP URL
  `http://100.77.206.41:4173`. Never give `localhost`, and never give the
  MagicDNS name (`*.tail33eb5e.ts.net`): Vite blocks that host.
- This app runs only on the local dev server, for local consumption. It never
  runs in production mode. Do not gate runtime behavior behind
  `import.meta.env.PROD`: dev is the real runtime. Production builds exist
  only for the build and test gates.
- When the scope above requires the full suite, all four gates must pass **in this order**: `pnpm run check` (0 errors, 0 warnings), `pnpm run build` (clean, and `build/index.js` actually exists), `pnpm test` (the web smoke test against `tests/baseline/web.json`), and `GET /` returning 200.
- `pnpm test` tests whatever is in `build/`, so it must run after `pnpm run build`. Testing a stale build records the old behaviour instead of the current one — that mistake put a 404 for `/diagnostics` into the golden.
- `pnpm test` is the "the web app still works exactly as before" gate. It boots the production build against a frozen synthetic fixture in a temp directory, so it never touches `data/fermentario.db`. Run it after changes to `src/routes/api` and `src/lib/server`, or when the user asks. To record an intended behaviour change, run `pnpm run test:web:update` and read the diff.
- A green build is not proof that a build exists. Check the output file, not only the exit code.
- At the end of every important task, or upon making an error and correcting it, you MUST update the `docs/lessons-learned.md` file.
- If you create a new tool like, for example, `yt-search.mjs`, document it in a `docs/TOOLS.md` file.
- UI standards and layout decisions live in `docs/DESIGN.md`. Consult it before adding or changing controls, comment buttons, collapsible sections, page widths, spacing, colors, typography or component sizes. Reuse the documented patterns.
- New skills go into `.agents`, not `.opencode` and not `.claude`.
- Keep `.agents/skills/fermentario-api/SKILL.md` current when API routes,
  request/response contracts, feature areas or agent permissions change. The
  skill is shipped to the user from Settings → Agents; update its examples and
  read/write limits in the same change as the API capability. Bump
  `.agents/skills/fermentario-api/VERSION` whenever the skill changes; Settings
  → Agents offers a safe update for managed copies and never overwrites local edits.
- Avoid assuming things as much as possible (while still being effective); when in doubt, verify or ask. Especially on important implementations.
- Read the installed source before asserting how a dependency behaves. `node_modules/@sveltejs/kit/src/core/config/options.js` settled a question that three wrong assumptions could not.
- If you have trouble solving a problem, check `docs/lessons-learned.md`.
- Never run any destructive action (`git reset --hard`, `git clean`, force-push, deleting files or branches, dropping changes) without asking the user first.
- Never use `window.confirm`. Use `src/lib/components/ConfirmDialog.svelte` for every destructive confirmation.

## Database schema changes
- Add a new numbered migration to `src/lib/platform/migrations.ts`. Never edit a migration that has already run on a journal.
- **Never add or edit a migration while `pnpm dev` or any process has the journal open.** Vite reloads the server modules, and the live app starts the new migration in place. On 5 Dec 2026 this put the active journal into `disk I/O error` and blocked every request until the process restarted.
- Required order for any schema change: stop the dev server, add the migration, run `pnpm run db:migrate:all`, then start the app. A running dev server must not migrate the active journal.
- In production, the active journal migrates automatically when the app opens it after a restart. New journals run every migration when created. The dev server refuses to open an older journal: it returns an actionable error instead of migrating.
- If `/api/journal` returns 503 with `disk I/O error` after a migration edit: stop the server at once. Copy `journal.db` and `journal.db-wal` aside. Do not run a second process, `VACUUM`, or another migration against the live file. Check `pragma integrity_check` on the copy, then start the app once.
- `db:migrate:all` writes a backup under `data/backups/<journal-id>/` before changing each journal and updates `journals.schema_version` in the registry. It keeps the five newest backups.
- If a journal is newer than the app, the command fails. Stop and update the app; do not force the migration.
- Restore and onboarding also run migrations. A failed restore must not activate a new journal.
