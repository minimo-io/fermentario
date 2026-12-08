<script lang="ts">
	import { onMount } from 'svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { showToast } from '$lib/toast.svelte';

	const MIN = 8;

	let configured = $state<boolean | null>(null);
	let updatedAt = $state(0);
	let current = $state('');
	let next = $state('');
	let repeat = $state('');
	let error = $state('');
	let saving = $state(false);
	let confirmingRemoval = $state(false);
	let removing = $state(false);

	onMount(() => void load());

	async function load() {
		try {
			const response = await fetch('/api/security', { cache: 'no-store' });
			if (!response.ok) throw new Error('Could not read the screen lock settings.');
			const data = (await response.json()) as { configured: boolean; updatedAt: number };
			configured = !!data.configured;
			updatedAt = data.updatedAt ?? 0;
		} catch (cause) {
			error = (cause as Error).message;
		}
	}

	function check(): string {
		if (next.length < MIN) return `Use at least ${MIN} characters.`;
		if (next !== repeat) return 'The two passwords are not the same.';
		if (configured && !current) return 'Enter the current password first.';
		return '';
	}

	async function save() {
		error = check();
		if (error) return;
		const wasConfigured = !!configured;
		saving = true;
		try {
			const response = await fetch('/api/security/password', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ password: next, current })
			});
			const data = (await response.json().catch(() => null)) as
				| { error?: string; configured?: boolean; updatedAt?: number }
				| null;
			if (!response.ok) throw new Error(data?.error ?? 'Could not save the password.');
			configured = !!data?.configured;
			updatedAt = data?.updatedAt ?? 0;
			current = '';
			next = '';
			repeat = '';
			showToast(wasConfigured ? 'Screen password changed.' : 'Screen password saved.', 'success');
		} catch (cause) {
			error = (cause as Error).message;
		} finally {
			saving = false;
		}
	}

	async function remove() {
		confirmingRemoval = false;
		error = '';
		removing = true;
		try {
			const response = await fetch('/api/security/password', {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ current })
			});
			const data = (await response.json().catch(() => null)) as
				| { error?: string; configured?: boolean; updatedAt?: number }
				| null;
			if (!response.ok) throw new Error(data?.error ?? 'Could not remove the password.');
			configured = !!data?.configured;
			updatedAt = data?.updatedAt ?? 0;
			current = '';
			next = '';
			repeat = '';
			showToast('Screen password removed.', 'success');
		} catch (cause) {
			error = (cause as Error).message;
		} finally {
			removing = false;
		}
	}
</script>

<section class="space-y-4" aria-label="Screen lock">
	<div>
		<h3 class="text-sm font-semibold text-stone-800 dark:text-stone-200">Screen lock</h3>
		<p class="mt-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
			The <code class="rounded bg-stone-100 px-1 py-0.5 text-[11px] dark:bg-stone-800">:slock</code> command hides the app behind this password until you enter it again. It locks this browser only, and the password is stored in this journal as a hash.
		</p>
		{#if configured}
			<p class="mt-1 text-[11px] text-stone-400 dark:text-stone-500">
				Saved{updatedAt ? ` ${new Date(updatedAt).toLocaleString()}` : ''}.
			</p>
		{:else if configured === false}
			<p class="mt-1 text-[11px] text-stone-400 dark:text-stone-500">No screen password yet.</p>
		{/if}
	</div>

	{#if configured}
		<label class="block">
			<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">Current password</span>
			<input bind:value={current} type="password" autocomplete="current-password" class="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950" />
		</label>
	{/if}
	<div class="grid gap-3 sm:grid-cols-2">
		<label class="block">
			<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">New password</span>
			<input bind:value={next} type="password" autocomplete="new-password" class="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950" />
		</label>
		<label class="block">
			<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">Repeat it</span>
			<input bind:value={repeat} type="password" autocomplete="new-password" class="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950" />
		</label>
	</div>

	{#if error}<p role="alert" class="text-xs text-rose-600 dark:text-rose-400">{error}</p>{/if}
	<p class="text-[11px] text-stone-400 dark:text-stone-500">
		There is no recovery. If you forget it, clear this site's data in the browser to drop the lock there; the journal keeps the hash.
	</p>

	<div class="flex gap-2">
		<button type="button" class="min-h-10 flex-1 rounded-full bg-stone-900 px-4 text-sm font-medium text-white disabled:opacity-60 dark:bg-stone-700" disabled={saving || configured === null} onclick={() => void save()}>
			{saving ? 'Saving…' : configured ? 'Change password' : 'Set password'}
		</button>
		{#if configured}
			<button type="button" class="min-h-10 rounded-full border border-stone-300 px-4 text-sm font-medium text-stone-700 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300" disabled={removing || !current} onclick={() => (confirmingRemoval = true)}>
				{removing ? 'Removing…' : 'Remove'}
			</button>
		{/if}
	</div>
</section>

{#if confirmingRemoval}
	<ConfirmDialog
		title="Remove the screen password?"
		message="The lock stops asking for a password. Notes and settings stay as they are."
		confirmLabel="Remove"
		topmost
		onConfirm={remove}
		onCancel={() => (confirmingRemoval = false)}
	/>
{/if}
