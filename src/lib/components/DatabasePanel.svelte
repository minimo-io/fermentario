<script lang="ts">
	import { onMount } from 'svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import QuoteDebugModal from '$lib/components/QuoteDebugModal.svelte';
	import {
		BACKUP_INTERVAL_DAYS,
		BACKUP_RETENTION_MAX,
		BACKUP_RETENTION_MIN,
		DEFAULT_DATABASE_BACKUP_SETTINGS,
		type DatabaseBackup,
		type DatabaseBackupSettings
	} from '$lib/database-backups';

	type Props = {
		onRestoreStart: (file: File) => void;
		onRestoreBackupStart: (backupName: string) => void;
	};
	let { onRestoreStart, onRestoreBackupStart }: Props = $props();

	const DB_EXTENSIONS = ['.db', '.sqlite', '.sqlite3'];

	let confirming = $state(false);
	let selected = $state<File | null>(null);
	let fileInput = $state<HTMLInputElement | null>(null);
	let restoreErr = $state('');
	let confirmingBackup = $state<DatabaseBackup | null>(null);
	let exporting = $state(false);
	let exportErr = $state('');
	let debugOpen = $state(false);
	let backupSettings = $state<DatabaseBackupSettings>({ ...DEFAULT_DATABASE_BACKUP_SETTINGS });
	let savedBackupSettings = $state<DatabaseBackupSettings>({ ...DEFAULT_DATABASE_BACKUP_SETTINGS });
	let retentionInput = $state(String(DEFAULT_DATABASE_BACKUP_SETTINGS.retentionCount));
	let backups = $state<DatabaseBackup[]>([]);
	let lastAutomaticBackupAt = $state(0);
	let backupsLoading = $state(true);
	let backupSaving = $state(false);
	let backupCreating = $state(false);
	let backupErr = $state('');
	let backupNotice = $state('');
	let confirmingRetention = $state(false);

	const retentionValid = $derived(
		/^\d+$/.test(retentionInput) &&
			Number(retentionInput) >= BACKUP_RETENTION_MIN &&
			Number(retentionInput) <= BACKUP_RETENTION_MAX
	);
	const backupSettingsChanged = $derived(
		backupSettings.enabled !== savedBackupSettings.enabled ||
			backupSettings.intervalDays !== savedBackupSettings.intervalDays ||
			(Number(retentionInput) || 0) !== savedBackupSettings.retentionCount
	);

	onMount(() => {
		void loadBackupState();
	});

	function applyBackupState(data: {
		settings?: DatabaseBackupSettings;
		lastAutomaticBackupAt?: number;
		backups?: DatabaseBackup[];
	}) {
		if (data.settings) {
			backupSettings = { ...data.settings };
			savedBackupSettings = { ...data.settings };
			retentionInput = String(data.settings.retentionCount);
		}
		lastAutomaticBackupAt = data.lastAutomaticBackupAt ?? 0;
		backups = Array.isArray(data.backups) ? data.backups : [];
	}

	async function loadBackupState() {
		backupsLoading = true;
		backupErr = '';
		try {
			const res = await fetch('/api/database/backups', { cache: 'no-store' });
			const data = (await res.json().catch(() => null)) as
				| { error?: string; settings?: DatabaseBackupSettings; lastAutomaticBackupAt?: number; backups?: DatabaseBackup[] }
				| null;
			if (!res.ok || !data) throw new Error(data?.error ?? 'Could not load database backups.');
			applyBackupState(data);
		} catch (err) {
			backupErr = (err as Error)?.message ?? 'Could not load database backups.';
		} finally {
			backupsLoading = false;
		}
	}

	function settingsFromDraft(): DatabaseBackupSettings {
		return { ...backupSettings, retentionCount: Number(retentionInput) };
	}

	async function persistBackupSettings() {
		if (!retentionValid || backupSaving) return;
		backupSaving = true;
		backupErr = '';
		backupNotice = '';
		try {
			const res = await fetch('/api/database/backups', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(settingsFromDraft())
			});
			const data = (await res.json().catch(() => null)) as
				| { error?: string; settings?: DatabaseBackupSettings; lastAutomaticBackupAt?: number; backups?: DatabaseBackup[] }
				| null;
			if (!res.ok || !data) throw new Error(data?.error ?? 'Could not save backup settings.');
			applyBackupState(data);
			backupNotice = 'Backup settings saved.';
		} catch (err) {
			backupErr = (err as Error)?.message ?? 'Could not save backup settings.';
		} finally {
			backupSaving = false;
			confirmingRetention = false;
		}
	}

	function saveBackupSettings() {
		if (Number(retentionInput) < savedBackupSettings.retentionCount) {
			confirmingRetention = true;
			return;
		}
		void persistBackupSettings();
	}

	async function createBackupNow() {
		if (backupCreating) return;
		backupCreating = true;
		backupErr = '';
		backupNotice = '';
		try {
			const res = await fetch('/api/database/backups', { method: 'POST' });
			const data = (await res.json().catch(() => null)) as
				| { error?: string; created?: DatabaseBackup; settings?: DatabaseBackupSettings; lastAutomaticBackupAt?: number; backups?: DatabaseBackup[] }
				| null;
			if (!res.ok || !data) throw new Error(data?.error ?? 'Could not create a database backup.');
			applyBackupState(data);
			backupNotice = 'Backup created.';
		} catch (err) {
			backupErr = (err as Error)?.message ?? 'Could not create a database backup.';
		} finally {
			backupCreating = false;
		}
	}

	function formatBackupDate(at: number): string {
		return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(at);
	}

	function formatBackupSize(bytes: number): string {
		if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	function backupKindLabel(kind: DatabaseBackup['kind']): string {
		if (kind === 'automatic') return 'Automatic';
		if (kind === 'manual') return 'Manual';
		if (kind === 'legacy') return 'Initial import';
		return 'Migration';
	}

	/** Download the database without navigating.
	 *
	 *  A same-origin <a download> is turned into a real navigation by iOS
	 *  Safari, which replaced the whole app. Fetching the bytes and saving them
	 *  from a blob URL works there and keeps the SPA state. The click on the
	 *  injected anchor is stopped from bubbling so SvelteKit's delegated
	 *  listener never sees it, and the element is removed straight after. */
	async function downloadDatabase(e: MouseEvent) {
		e.preventDefault();
		if (exporting) return;
		exporting = true;
		exportErr = '';
		try {
			const res = await fetch('/api/export');
			if (!res.ok) throw new Error('The database could not be prepared.');
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `fermentario-${new Date().toISOString().slice(0, 10)}.db`;
			a.addEventListener('click', (ev) => ev.stopPropagation());
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		} catch (err) {
			exportErr = (err as Error)?.message ?? 'The download failed.';
		} finally {
			exporting = false;
		}
	}

	function pickFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0] ?? null;
		restoreErr = '';
		if (!file) {
			selected = null;
			return;
		}
		if (!DB_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext))) {
			selected = null;
			input.value = '';
			restoreErr = 'Choose a .db, .sqlite or .sqlite3 file.';
			return;
		}
		if (file.size === 0) {
			selected = null;
			input.value = '';
			restoreErr = 'That file is empty. Choose a database file.';
			return;
		}
		selected = file;
	}

	function askRestore() {
		if (!selected) return;
		restoreErr = '';
		confirming = true;
	}

	function startRestore() {
		if (!selected) return;
		const file = selected;
		selected = null;
		confirming = false;
		if (fileInput) fileInput.value = '';
		onRestoreStart(file);
	}

	function startBackupRestore() {
		if (!confirmingBackup) return;
		const backupName = confirmingBackup.name;
		confirmingBackup = null;
		onRestoreBackupStart(backupName);
	}
</script>

<div>
	<a
		href="/api/export"
		download="fermentario-{new Date().toISOString().slice(0, 10)}.db"
		class="inline-flex items-center gap-2 rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-4 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 {exporting ? 'opacity-60' : ''}"
		aria-disabled={exporting}
		onclick={downloadDatabase}
	>{exporting ? 'Downloading…' : 'Download database'}</a>
	<p class="mt-1.5 text-[11px] leading-snug text-stone-400 dark:text-stone-500">
		A complete SQLite file of your journal: notes, tasks, principles, comments, tags, holdings,
		goals, trades, stock items, recaps and questions. Keep it somewhere safe.
	</p>
	{#if exportErr}
		<p class="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">{exportErr}</p>
	{/if}
</div>

<div class="mt-4 border-t border-stone-200 dark:border-stone-800 pt-4">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<p class="text-xs font-medium text-stone-500 dark:text-stone-400">Backups stored on this device</p>
		<button
			type="button"
			class="rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
			onclick={createBackupNow}
			disabled={backupsLoading || backupCreating}
		>{backupCreating ? 'Creating…' : 'Back up now'}</button>
	</div>
	<p class="mt-1.5 text-[11px] leading-snug text-stone-400 dark:text-stone-500">
		Backups contain private journal data and are not encrypted. They stay on this device.
	</p>

	<div class="mt-3 rounded-xl border border-stone-200 dark:border-stone-800 p-3">
		<label class="flex items-start gap-2 text-xs font-medium text-stone-700 dark:text-stone-300">
			<input
				type="checkbox"
				class="mt-0.5 accent-stone-800 dark:accent-stone-200"
				checked={backupSettings.enabled}
				onchange={(event) => (backupSettings = { ...backupSettings, enabled: event.currentTarget.checked })}
				disabled={backupsLoading || backupSaving}
			/>
			<span>Enable automatic backups</span>
		</label>
		<div class="mt-3 grid gap-3 sm:grid-cols-2">
			{#if backupSettings.enabled}
				<label class="grid gap-1 text-[11px] text-stone-500 dark:text-stone-400">
					<span>Backup schedule</span>
					<select
						class="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-2 text-xs text-stone-700 dark:text-stone-200"
						value={backupSettings.intervalDays}
						onchange={(event) => (backupSettings = { ...backupSettings, intervalDays: Number(event.currentTarget.value) as DatabaseBackupSettings['intervalDays'] })}
						disabled={backupsLoading || backupSaving}
					>
						{#each BACKUP_INTERVAL_DAYS as days (days)}
							<option value={days}>{days === 1 ? 'Daily' : `Every ${days} days`}</option>
						{/each}
					</select>
				</label>
			{/if}
			<label class="grid gap-1 text-[11px] text-stone-500 dark:text-stone-400">
				<span>Keep backups</span>
				<div class="flex items-center gap-2">
					<input
						type="number"
						min={BACKUP_RETENTION_MIN}
						max={BACKUP_RETENTION_MAX}
						step="1"
						value={retentionInput}
						oninput={(event) => (retentionInput = event.currentTarget.value)}
						class="w-20 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-2 text-xs text-stone-700 dark:text-stone-200"
						aria-label="Number of backups to keep"
						disabled={backupsLoading || backupSaving}
					/>
					<span>files (1–{BACKUP_RETENTION_MAX})</span>
				</div>
			</label>
		</div>
		<p class="mt-2 text-[11px] leading-snug text-stone-400 dark:text-stone-500">
			{#if lastAutomaticBackupAt}
				Last automatic backup: {formatBackupDate(lastAutomaticBackupAt)}.
			{:else}
				No automatic backup has run yet.
			{/if}
			Oldest files are removed when the limit is reached.
		</p>
		<div class="mt-3 flex flex-wrap items-center gap-2">
			<button
				type="button"
				class="rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
				onclick={saveBackupSettings}
				disabled={backupsLoading || backupSaving || !backupSettingsChanged || !retentionValid}
			>{backupSaving ? 'Saving…' : 'Save backup settings'}</button>
			{#if backupsLoading}
				<span class="text-[11px] text-stone-400 dark:text-stone-500">Loading backups…</span>
			{/if}
		</div>
	</div>

	{#if backupErr}
		<p class="mt-2 text-[11px] text-rose-600 dark:text-rose-400" role="alert">{backupErr}</p>
	{:else if backupNotice}
		<p class="mt-2 text-[11px] text-emerald-700 dark:text-emerald-400" role="status">{backupNotice}</p>
	{/if}

	<div class="mt-3">
		<p class="mb-2 text-[11px] font-medium text-stone-500 dark:text-stone-400">Latest backups</p>
		{#if !backupsLoading && backups.length === 0}
			<p class="text-[11px] text-stone-400 dark:text-stone-500">No backups stored yet.</p>
		{:else if backups.length > 0}
			<ul class="divide-y divide-stone-100 dark:divide-stone-800">
				{#each backups as backup (backup.name)}
					<li class="flex min-w-0 items-center justify-between gap-3 py-2">
						<div class="min-w-0">
							<p class="truncate text-xs text-stone-700 dark:text-stone-300">
								{backupKindLabel(backup.kind)} · {formatBackupDate(backup.createdAt)}
							</p>
							<p class="mt-0.5 text-[10px] text-stone-400 dark:text-stone-500">
								{formatBackupSize(backup.sizeBytes)}
							</p>
							{#if backup.usedOnceToRestore}
								<p class="mt-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
									Used once to restore
								</p>
							{/if}
						</div>
						<div class="flex shrink-0 items-center gap-1.5">
							<button
								type="button"
								class="rounded-full border border-rose-300 dark:border-rose-800 px-3 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:cursor-not-allowed disabled:opacity-50"
								onclick={() => (confirmingBackup = backup)}
								disabled={backupsLoading}
							>Restore…</button>
							<a
								href="/api/database/backups/{encodeURIComponent(backup.name)}"
								class="rounded-full border border-stone-300 dark:border-stone-700 px-3 py-1 text-[11px] font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
							>Download</a>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<div class="mt-4 border-t border-stone-200 dark:border-stone-800 pt-4">
	<p class="text-xs font-medium text-stone-500 dark:text-stone-400">Restore from database</p>
	<div class="mt-2 flex flex-wrap items-center gap-2">
		<input
			bind:this={fileInput}
			type="file"
			accept=".db,.sqlite,.sqlite3,application/vnd.sqlite3"
			onchange={pickFile}
			class="max-w-full text-[11px] text-stone-500 dark:text-stone-400 file:mr-2 file:rounded-full file:border file:border-stone-300 dark:file:border-stone-700 file:bg-white dark:file:bg-stone-900 file:px-3 file:py-1.5 file:text-[11px] file:font-medium file:text-stone-600 dark:file:text-stone-300 hover:file:bg-stone-100 dark:hover:file:bg-stone-800"
		/>
		<button
			type="button"
			class="rounded-full border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-rose-50 dark:disabled:hover:bg-rose-950/40"
			onclick={askRestore}
			disabled={!selected}
		>Restore…</button>
	</div>
	<p class="mt-1.5 text-[11px] leading-snug text-stone-400 dark:text-stone-500">
		Replaces everything currently stored: notes, tasks, principles, comments, tags, holdings,
		goals, trades, stock items, recaps, questions and tag colors. Download a backup first if you want to keep
		what is here now.
	</p>
	{#if restoreErr}
		<p class="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">{restoreErr}</p>
	{/if}
</div>

<div class="mt-4 border-t border-stone-200 dark:border-stone-800 pt-4">
	<div class="flex flex-wrap gap-2">
		<a
			href="/admin/diagnostics"
			class="inline-flex items-center gap-2 rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-4 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
			>Diagnostics</a
		>
		<button
			type="button"
			class="inline-flex items-center gap-2 rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-4 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
			aria-haspopup="dialog"
			onclick={() => (debugOpen = true)}
		>Quote fetches</button>
	</div>
	<p class="mt-1.5 text-[11px] leading-snug text-stone-400 dark:text-stone-500">
		What this device supports: cross-origin isolation, WebGPU, speech, storage. Quote fetches show
		every stock, FII and BTC price attempt with its source, price or error. Copy the report when
		reporting a problem.
	</p>
</div>

{#if debugOpen}
	<QuoteDebugModal onClose={() => (debugOpen = false)} />
{/if}

{#if confirming && selected}
	<ConfirmDialog
		title="Replace your journal?"
		message="{selected.name} will replace everything stored right now: every note, task, principle, comment, tag, holding, trade, goal, stock item, weekly recap and saved question with its answer. This cannot be undone. Download a backup first if you want to keep what is here."
		confirmLabel="Replace everything"
		cancelLabel="Cancel"
		confirmTone="danger"
		onConfirm={startRestore}
		onCancel={() => { confirming = false; }}
	/>
{/if}

{#if confirmingBackup}
	<ConfirmDialog
		title="Restore this backup?"
		message="{confirmingBackup.name} will replace everything stored in the active journal: notes, tasks, principles, comments, tags, holdings, trades, goals, stock items, recaps and saved questions. This cannot be undone. Download a backup first if you want to keep what is here now."
		confirmLabel="Restore backup"
		cancelLabel="Cancel"
		confirmTone="danger"
		onConfirm={startBackupRestore}
		onCancel={() => { confirmingBackup = null; }}
	/>
{/if}

{#if confirmingRetention}
	<ConfirmDialog
		title="Delete older backups?"
		message="Saving this limit will keep only the newest {retentionInput} backup files and permanently delete older files."
		confirmLabel="Delete older backups"
		cancelLabel="Cancel"
		confirmTone="danger"
		onConfirm={() => { void persistBackupSettings(); }}
		onCancel={() => { confirmingRetention = false; }}
	/>
{/if}
