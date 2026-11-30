<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { onDestroy } from 'svelte';
	import { onMount } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import { vault, type StoredVault } from '$lib/vault.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { connectivity } from '$lib/connectivity.svelte';
	import {
		cacheVaultFile,
		cacheVaultList,
		deleteCachedVault,
		getCachedVaultFile,
		getMostRecentCachedVaultList
	} from '$lib/vault-cache';

	let password = $state('');
	let vaults = $state<StoredVault[]>([]);
	let journalId = $state('');
	let selectedId = $state('');
	let fileBusy = $state(false);
	let listError = $state('');
	let cachedFile = $state(false);
	let updateAvailable = $state(false);
	let checkingUpdates = $state(false);
	let removeTarget = $state<StoredVault | null>(null);
	let revealed = $state(false);
	let copied = $state('');
	let copyError = $state('');
	let copyTimer: ReturnType<typeof setTimeout> | null = null;
	onDestroy(() => { if (copyTimer) clearTimeout(copyTimer); });
	onMount(() => {
		connectivity.init();
		void loadVaults();
		const timer = setInterval(() => {
			if (!connectivity.online) return;
			void fetch('/api/vaults', { cache: 'no-store' })
				.then(async (response) => ({ ok: response.ok, status: response.status, data: response.ok ? await response.json() as { journalId?: string } : null }))
				.then(({ ok, status, data }) => {
					if (!ok && status === 409) {
						vault.lock();
						selectedId = '';
						vault.selectedVaultId = '';
						journalId = '';
						return;
					}
					if (ok && data?.journalId === journalId) {
						checkingUpdates = true;
						void loadVaults().finally(() => { checkingUpdates = false; });
					}
					if (data?.journalId && journalId && data.journalId !== journalId) {
						vault.lock();
						selectedId = '';
						vault.selectedVaultId = '';
						cachedFile = false;
						void loadVaults();
					}
				})
				.catch(() => {});
		}, 15_000);
		return () => clearInterval(timer);
	});
	const matches = $derived.by(() => {
		const query = vault.query.trim().toLowerCase();
		return vault.rows.filter((row) => !query || [row.title, row.username, row.url, row.group].some((value) => value.toLowerCase().includes(query)));
	});
	const row = $derived(vault.rows.find((entry) => entry.id === vault.selected));
	const detail = $derived(vault.detail?.id === vault.selected ? vault.detail : null);
	const safeUrl = $derived.by(() => {
		try {
			const url = new URL(row?.url ?? '');
			return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
		} catch { return ''; }
	});

	async function loadVaults() {
		try {
			const response = await fetch('/api/vaults', { cache: 'no-store' });
			const data = await response.json();
			if (!response.ok) throw new Error(data.error ?? 'Could not load stored vaults.');
			journalId = data.journalId;
			vaults = data.vaults;
			await cacheVaultList(journalId, vaults).catch(() => {});
			const wanted = vault.selectedVaultId || selectedId;
			selectedId = vaults.some((item) => item.id === wanted) ? wanted : vaults[0]?.id ?? '';
			vault.selectedVaultId = selectedId;
			vault.journalId = journalId;
			const cached = selectedId ? await getCachedVaultFile(journalId, selectedId).catch(() => null) : null;
			cachedFile = !!cached;
			updateAvailable = !!cached && !!vaults.find((item) => item.id === selectedId && item.updatedAt > cached.updatedAt);
			listError = '';
		} catch (cause) {
			const cached = await getMostRecentCachedVaultList().catch(() => null);
			if (cached) {
				journalId = cached.journalId;
				vaults = cached.vaults;
				const wanted = vault.selectedVaultId || selectedId;
				selectedId = vaults.some((item) => item.id === wanted) ? wanted : vaults[0]?.id ?? '';
				vault.selectedVaultId = selectedId;
				vault.journalId = journalId;
				cachedFile = !!(selectedId && await getCachedVaultFile(journalId, selectedId).catch(() => null));
				listError = '';
			} else {
				listError = (cause as Error).message ?? 'Could not load stored vaults.';
			}
		}
	}
	function close() {
		password = '';
		revealed = false;
		vault.closeModal();
	}
	async function unlock() {
		if (!selectedId || !password || fileBusy) return;
		const secret = password;
		password = '';
		fileBusy = true;
		try {
			let data: ArrayBuffer;
			try {
				const response = await fetch(`/api/vaults/${encodeURIComponent(selectedId)}`, { cache: 'no-store' });
				if (!response.ok) throw new Error('Could not read the stored vault file.');
				data = await response.arrayBuffer();
				const item = vaults.find((entry) => entry.id === selectedId);
				if (item && await cacheVaultFile(journalId, item, data)) {
					cachedFile = true;
					updateAvailable = false;
				}
			} catch (networkError) {
				const cached = await getCachedVaultFile(journalId, selectedId);
				if (!cached) throw networkError;
				data = cached.bytes.slice(0);
				cachedFile = true;
			}
			await vault.unlock(data, secret, selectedId, journalId);
		} catch (cause) {
			vault.error = (cause as Error).message ?? 'Could not read the stored vault file.';
		} finally { fileBusy = false; }
	}
	async function storeFile(input: HTMLInputElement, replace = false) {
		const file = input.files?.[0];
		input.value = '';
		if (!file || fileBusy) return;
		fileBusy = true;
		listError = '';
		try {
			const form = new FormData();
			form.set('file', file);
			const bytes = await file.arrayBuffer();
			const response = await fetch(replace ? `/api/vaults/${encodeURIComponent(selectedId)}` : '/api/vaults', {
				method: replace ? 'PUT' : 'POST',
				body: form
			});
			const result = await response.json();
			if (!response.ok) throw new Error(result.error ?? 'Could not store this KDBX file.');
			await loadVaults();
			if (!replace && result.vault?.id) selectedId = result.vault.id;
			if (result.vault && await cacheVaultFile(journalId, result.vault as StoredVault, bytes)) cachedFile = true;
			vault.selectedVaultId = selectedId;
		} catch (cause) { listError = (cause as Error).message ?? 'Could not store this KDBX file.'; }
		finally { fileBusy = false; }
	}
	async function removeVault() {
		if (!removeTarget) return;
		const target = removeTarget;
		removeTarget = null;
		if (vault.selectedVaultId === target.id) vault.lock();
		await deleteCachedVault(journalId, target.id).catch(() => {});
		try {
			const response = await fetch(`/api/vaults/${encodeURIComponent(target.id)}`, { method: 'DELETE' });
			if (!response.ok) {
				const result = await response.json();
				throw new Error(result.error ?? 'Could not remove this vault.');
			}
			if (selectedId === target.id) selectedId = '';
			await loadVaults();
		} catch (cause) { listError = (cause as Error).message ?? 'Could not remove this vault.'; }
	}
	function choose(id: string) {
		if (vault.unlocked && vault.selectedVaultId !== id) vault.lock();
		selectedId = id;
		vault.selectedVaultId = id;
		vault.journalId = journalId;
		password = '';
		revealed = false;
		updateAvailable = false;
		void getCachedVaultFile(journalId, id).then((cached) => { cachedFile = !!cached; }).catch(() => { cachedFile = false; });
	}
	async function copy(value: string, label: string) {
		copied = '';
		copyError = '';
		try {
			await navigator.clipboard.writeText(value);
			if (copyTimer) clearTimeout(copyTimer);
			copied = label;
			copyTimer = setTimeout(() => { copied = ''; copyTimer = null; }, 2000);
		} catch {
			copyError = 'Copy failed. Check browser clipboard permissions.';
		}
	}
	function select(id: string) {
		revealed = false;
		copied = '';
		copyError = '';
		vault.select(id);
	}
</script>

<div
	class="fixed inset-0 z-[70] flex h-dvh flex-col bg-white dark:bg-stone-900"
	role="dialog"
	aria-modal="true"
	aria-labelledby="vault-title"
	tabindex="-1"
	onclick={(event) => { if (event.target === event.currentTarget) close(); }}
	onkeydown={(event) => { if (event.key === 'Escape') close(); }}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<div class="mx-auto flex h-full min-h-0 w-full max-w-2xl flex-col overflow-hidden px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
		<div class="flex items-center justify-between gap-3">
			<h2 id="vault-title" class="text-base font-semibold text-stone-900 dark:text-stone-100">Password vault</h2>
			<div class="flex items-center gap-2">
				{#if vault.unlocked || vault.loading}
					<button type="button" class="rounded-full border border-rose-200 px-3 py-1 text-xs font-medium text-rose-700 dark:border-rose-800 dark:text-rose-300" onclick={() => { vault.lock(); password = ''; revealed = false; }}>Lock vault</button>
				{/if}
				<button type="button" class="grid h-8 w-8 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Close" onclick={close}><X class="h-4 w-4" /></button>
			</div>
		</div>
		<div class="mt-3 rounded-lg px-3 py-2 text-xs font-medium {connectivity.online ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200' : cachedFile ? 'bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-100' : 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300'}" role="status">
			{#if connectivity.online}
				{#if checkingUpdates}Online · checking for updates
				{:else if updateAvailable}Online · a newer server copy is available
				{:else if selectedId}Online · vault ready
				{:else}Online · choose a vault{/if}
			{:else if cachedFile}
				Offline · using saved vault
			{:else}
				Offline · vault unavailable
			{/if}
		</div>
		{#if !vault.unlocked}
			<div class="mt-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
				<p class="text-sm text-stone-500 dark:text-stone-400">Stored KDBX files belong to this loaded journal. Files stay on the server; master passwords are never saved.</p>
				<label class="inline-flex w-fit cursor-pointer items-center rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800 {connectivity.online ? '' : 'pointer-events-none opacity-50'}">
					{fileBusy ? 'Working…' : 'Add a vault'}
					<input class="sr-only" type="file" accept=".kdbx,application/octet-stream" disabled={fileBusy || vault.loading} onchange={(event) => void storeFile(event.currentTarget)} />
				</label>
				{#if listError}<p class="text-sm text-rose-700 dark:text-rose-300" role="alert">{listError}</p>{/if}
				{#if vaults.length}
					<ul class="space-y-1" aria-label="Stored vaults">
						{#each vaults as item (item.id)}
							<li class="flex items-center gap-2 rounded-xl {selectedId === item.id ? 'bg-stone-100 dark:bg-stone-800' : ''}">
								<button type="button" class="min-w-0 flex-1 px-3 py-2 text-left" aria-pressed={selectedId === item.id} onclick={() => choose(item.id)}>
									<span class="block truncate text-sm font-medium text-stone-900 dark:text-stone-100">{item.name}</span>
									<span class="text-xs text-stone-500">{(item.size / 1024 / 1024).toFixed(1)} MB · updated {new Date(item.updatedAt).toLocaleDateString()}</span>
								</button>
								<button type="button" class="rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-600 dark:border-stone-700 dark:text-stone-300" disabled={fileBusy || !connectivity.online} onclick={() => removeTarget = item}>Remove</button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500 dark:border-stone-700">No vaults stored for this journal yet.</p>
				{/if}
				{#if selectedId}
					<div class="mt-auto space-y-3 border-t border-stone-200 pt-4 dark:border-stone-800">
						<div class="flex flex-wrap items-center gap-3">
							<strong class="min-w-0 flex-1 truncate text-sm text-stone-800 dark:text-stone-200">{vaults.find((item) => item.id === selectedId)?.name}</strong>
							<label class="cursor-pointer text-xs text-blue-700 underline dark:text-blue-300 {!connectivity.online ? 'pointer-events-none opacity-50' : ''}">Replace file
								<input class="sr-only" type="file" accept=".kdbx,application/octet-stream" disabled={fileBusy || vault.loading} onchange={(event) => void storeFile(event.currentTarget, true)} />
							</label>
						</div>
						<form class="flex flex-wrap items-end gap-3" onsubmit={(event) => { event.preventDefault(); void unlock(); }}>
							<label class="min-w-48 flex-1 text-sm font-medium text-stone-700 dark:text-stone-200">Master password
								<input class="mt-1 w-full rounded-xl border border-stone-300 bg-transparent px-3 py-2 text-sm dark:border-stone-700" type="password" autocomplete="off" bind:value={password} disabled={vault.loading || fileBusy} />
							</label>
							<button class="rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-stone-700" type="submit" disabled={!password || vault.loading || fileBusy || (!connectivity.online && !cachedFile)}>{vault.loading || fileBusy ? 'Unlocking…' : 'Unlock selected'}</button>
						</form>
						{#if vault.error}<p class="text-sm text-rose-700 dark:text-rose-300" role="alert">{vault.error}</p>{/if}
					</div>
				{/if}
			</div>
		{:else}
			<p class="mt-2 text-xs text-rose-700 dark:text-rose-300">Unlocked · locks after 5 minutes idle or 1 minute in the background.</p>
			<input class="mt-4 w-full rounded-xl border border-stone-300 bg-transparent px-3 py-2 text-sm dark:border-stone-700" type="search" placeholder="Search entries" aria-label="Search vault entries" bind:value={vault.query} />
			<div class="mt-3 grid min-h-0 flex-1 gap-3 overflow-y-auto sm:grid-cols-2">
				<ul class="space-y-1">
					{#each matches as item (item.id)}
						<li><button type="button" class="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-stone-100 dark:hover:bg-stone-800 {vault.selected === item.id ? 'bg-stone-100 dark:bg-stone-800' : ''}" onclick={() => select(item.id)}>
							<span class="block font-medium text-stone-900 dark:text-stone-100">{item.title || '(Untitled)'}</span>
							<span class="block truncate text-xs text-stone-500">{item.username || item.group}</span>
						</button></li>
					{:else}<li class="p-3 text-sm text-stone-500">No matching entries.</li>{/each}
				</ul>
				{#if row}
					<div class="min-w-0 space-y-3 rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-800/60">
						<h3 class="break-words font-semibold text-stone-900 dark:text-stone-100">{row.title || '(Untitled)'}</h3>
						<p class="break-words text-xs text-stone-500">{row.group}</p>
						<div><p class="text-xs font-medium text-stone-500">Username</p><p class="break-all">{row.username || '—'}</p>{#if row.username}<button type="button" class="text-xs underline {copied === 'Username' ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-700 dark:text-blue-300'}" onclick={() => copy(row.username, 'Username')}>{copied === 'Username' ? 'Copied!' : 'Copy username'}</button>{/if}</div>
						<div><p class="text-xs font-medium text-stone-500">Password</p><p class="break-all">{detail ? (revealed ? detail.password : '••••••••') : 'Loading…'}</p>{#if detail}
							<button type="button" class="mr-3 text-xs text-blue-700 underline dark:text-blue-300" onclick={() => revealed = !revealed}>{revealed ? 'Hide' : 'Reveal'}</button>
							<button type="button" class="text-xs underline {copied === 'Password' ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-700 dark:text-blue-300'}" onclick={() => copy(detail.password, 'Password')}>{#if copied === 'Password'}<span transition:fade={{ duration: motionMs(180) }}>Copied!</span>{:else}Copy password{/if}</button>
						{/if}</div>
						{#if row.url}<div><p class="text-xs font-medium text-stone-500">URL</p>{#if safeUrl}<a class="break-all text-blue-700 underline dark:text-blue-300" href={safeUrl} target="_blank" rel="noopener noreferrer">{row.url}</a>{:else}<p class="break-all">{row.url}</p>{/if}</div>{/if}
						{#if detail?.notes}<div><p class="text-xs font-medium text-stone-500">Notes</p><p class="whitespace-pre-wrap break-words">{detail.notes}</p><button type="button" class="text-xs underline {copied === 'Notes' ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-700 dark:text-blue-300'}" onclick={() => copy(detail.notes, 'Notes')}>{copied === 'Notes' ? 'Copied!' : 'Copy notes'}</button></div>{/if}
						{#if copied}<span class="sr-only" role="status">{copied} copied.</span>{/if}
						{#if copyError}<p class="text-xs text-rose-700 dark:text-rose-300" role="alert">{copyError}</p>{/if}
					</div>
				{:else}<p class="p-3 text-sm text-stone-500">Select an entry.</p>{/if}
			</div>
		{/if}
	</div>
</div>
{#if removeTarget}
	<ConfirmDialog
		title="Remove stored vault?"
		message={`This permanently removes “${removeTarget.name}” from this journal. It does not affect any other copy of the KDBX file.`}
		confirmLabel="Remove vault"
		topmost
		onConfirm={() => void removeVault()}
		onCancel={() => (removeTarget = null)}
	/>
{/if}
