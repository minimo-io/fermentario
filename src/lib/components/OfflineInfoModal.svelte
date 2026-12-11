<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import X from '@lucide/svelte/icons/x';
	import WifiOff from '@lucide/svelte/icons/wifi-off';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import { offlineNotes } from '$lib/offline-notes.svelte';

	type Props = { onClose: () => void };
	let { onClose }: Props = $props();
	const summary = $derived(offlineNotes.summary);

	function formatTime(value: number): string {
		return new Date(value).toLocaleString(undefined, {
			day: 'numeric',
			month: 'short',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape') onClose();
	}
</script>

<div
	class="fixed inset-0 z-[100] grid place-items-end bg-stone-900/40 p-4 backdrop-blur-md dark:bg-black/60 sm:place-items-center"
	role="dialog"
	aria-modal="true"
	aria-labelledby="offline-info-title"
	tabindex="-1"
	onclick={(event) => { if (event.target === event.currentTarget) onClose(); }}
	onkeydown={closeOnEscape}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<section class="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-stone-900" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
		<header class="flex items-start justify-between gap-3">
			<div class="flex items-center gap-2">
				<WifiOff class="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
				<h2 id="offline-info-title" class="text-sm font-semibold text-stone-900 dark:text-stone-100">What’s available offline?</h2>
			</div>
			<button
				type="button"
				class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-stone-200"
				aria-label="Close offline information"
				onclick={onClose}
			><X class="h-4 w-4" /></button>
		</header>

		{#if summary}
			<p class="mt-3 text-xs text-stone-500 dark:text-stone-400">
				{summary.totalAvailable} of {summary.totalSelected} selected notes are saved on this device.
			</p>
			<ul class="mt-3 space-y-1.5 text-sm text-stone-700 dark:text-stone-300">
				<li class="flex justify-between gap-3"><span>Notes linked in Slogan</span><span class="tabular-nums">{summary.availableGroups.slogan.length}</span></li>
				<li class="flex justify-between gap-3"><span>Mantra note</span><span class="tabular-nums">{summary.availableGroups.mantra.length}</span></li>
				<li class="flex justify-between gap-3"><span>Featured notes</span><span class="tabular-nums">{summary.availableGroups.featured.length}</span></li>
				<li class="flex justify-between gap-3"><span>Latest non-featured notes</span><span class="tabular-nums">{summary.availableGroups.recent.length}</span></li>
			</ul>
			<p class="mt-3 text-[11px] text-stone-400 dark:text-stone-500">Last sync: {formatTime(summary.savedAt)}</p>
			{#if summary.incomplete || summary.totalAvailable < summary.totalSelected}
				<p class="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="status">
					Some selected notes could not be saved. The counts above show the copies available now.
				</p>
			{/if}
		{:else}
			<p class="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="status">
				This device has not saved an offline notes pack yet. Connect to the internet to sync it.
			</p>
		{/if}

		<div class="mt-4 space-y-2 border-t border-stone-200 pt-3 text-xs leading-relaxed text-stone-500 dark:border-stone-800 dark:text-stone-400">
			<p>Offline copies are read-only. You need internet to edit notes, change settings, or add comments.</p>
			<p>Note text and saved comments are available. Comments may be out of date; cover images are not saved offline.</p>
			<p>The pack is stored in this browser. If you lock the app, reconnect before you unlock it.</p>
		</div>

		<div class="mt-5 flex justify-end">
			<button
				type="button"
				class="rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 dark:bg-stone-700 dark:hover:bg-stone-600"
				onclick={onClose}
			>Close</button>
		</div>
	</section>
</div>
