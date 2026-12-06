<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';

	type Props = {
		title: string;
		message: string;
		keepLabel: string;
		otherLabel: string;
		topmost?: boolean;
		onKeep: () => void;
		onOther: () => void;
	};
	let {
		title,
		message,
		keepLabel,
		otherLabel,
		topmost = false,
		onKeep,
		onOther
	}: Props = $props();

	/** The editors listen on `window` for Escape and ⌘↵. While this dialog is
	 *  open those keys must not close the editor or save over the draft. */
	function guardKeys(event: KeyboardEvent) {
		const saveChord = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
		if (event.key !== 'Escape' && !saveChord) return;
		event.stopImmediatePropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			onKeep();
		}
	}
</script>

<svelte:window onkeydowncapture={guardKeys} />

<div
	class="fixed inset-0 {topmost ? 'z-[80]' : 'z-50'} grid place-items-center bg-stone-900/40 p-4 backdrop-blur-md dark:bg-black/60"
	role="dialog"
	aria-modal="true"
	aria-labelledby="draft-conflict-title"
	tabindex="-1"
	onclick={(event) => {
		if (event.target === event.currentTarget) onKeep();
	}}
	onkeydown={(event) => {
		if (event.key === 'Escape') onKeep();
	}}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<div
		class="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-stone-900"
		transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}
	>
		<h2 id="draft-conflict-title" class="text-sm font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
		<p class="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-stone-300">{message}</p>
		<div class="mt-5 flex justify-end gap-2">
			<button
				type="button"
				class="rounded-full border border-stone-200 px-4 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800"
				onclick={onOther}
			>{otherLabel}</button>
			<button
				type="button"
				class="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
				onclick={onKeep}
			>{keepLabel}</button>
		</div>
	</div>
</div>
