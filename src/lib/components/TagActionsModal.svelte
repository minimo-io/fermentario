<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import X from '@lucide/svelte/icons/x';
	import { DEFAULT_TAG_COLOR, TAG_PALETTE, isTagColorKey, type TagColorKey } from '$lib/tag-palette';
	import { tagColors } from '$lib/tag-colors.svelte';

	type Props = {
		tag: string;
		color: string;
		description: string;
		onClose: () => void;
		onSaved: (metadata: { color: TagColorKey; description: string }) => void;
	};
	let { tag, color, description, onClose, onSaved }: Props = $props();
	// This modal mounts only when opened, so initialize its draft from the page data.
	// svelte-ignore state_referenced_locally
	let draft = $state(description);
	// svelte-ignore state_referenced_locally
	let selectedColor = $state<TagColorKey>(isTagColorKey(color) ? color : DEFAULT_TAG_COLOR);
	let colorChanged = $state(false);
	let saving = $state(false);
	let error = $state('');

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		saving = true;
		error = '';
		try {
			const updates: { color?: TagColorKey; description: string } = {
				description: draft.trim()
			};
			if (colorChanged) updates.color = selectedColor;
			const saved = await tagColors.update(tag, updates);
			onSaved({ color: saved.color, description: saved.description });
			onClose();
		} catch (e) {
			error = (e as Error)?.message ?? 'Failed to save tag.';
		} finally {
			saving = false;
		}
	}
</script>

<div
	class="fixed inset-0 z-50 grid place-items-center bg-stone-900/40 dark:bg-black/60 p-4 backdrop-blur-md"
	role="dialog"
	aria-modal="true"
	aria-label="Edit tag #{tag}"
	tabindex="-1"
	onclick={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}
	onkeydown={(event) => { if (event.key === 'Escape' && !saving) onClose(); }}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<form
		class="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-stone-900"
		onsubmit={save}
		transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}
	>
		<div class="mb-4 flex items-center justify-between">
			<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Edit #{tag}</h2>
			<button
				type="button"
				class="grid h-8 w-8 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-stone-200"
				aria-label="Close"
				disabled={saving}
				onclick={onClose}
			><X class="h-4 w-4" /></button>
		</div>

		<label for="tag-description" class="mb-1.5 block text-xs font-medium text-stone-700 dark:text-stone-300">Description</label>
		<textarea
			id="tag-description"
			class="min-h-24 w-full resize-y rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm leading-relaxed text-stone-800 outline-none placeholder:text-stone-400 focus:border-stone-500 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100 dark:placeholder:text-stone-500"
			placeholder="Describe what this tag is for…"
			maxlength="500"
			bind:value={draft}
			disabled={saving}
		></textarea>
		<p class="mt-1 text-right text-[11px] tabular-nums text-stone-400 dark:text-stone-500">{draft.length}/500</p>

		<fieldset class="mt-4">
			<legend class="mb-2 text-xs font-medium text-stone-700 dark:text-stone-300">Color</legend>
			<div class="grid grid-cols-6 gap-2">
				{#each Object.entries(TAG_PALETTE) as [key, palette] (key)}
					<button
						type="button"
						class="grid aspect-square place-items-center rounded-xl {palette.dot} {selectedColor === key ? 'ring-2 ring-stone-900 ring-offset-2 ring-offset-white dark:ring-stone-100 dark:ring-offset-stone-900' : ''}"
						aria-label={palette.label}
						aria-pressed={selectedColor === key}
						title={palette.label}
						disabled={saving}
						onclick={() => { selectedColor = key as TagColorKey; colorChanged = true; }}
					></button>
				{/each}
			</div>
		</fieldset>

		{#if error}
			<p class="mt-3 text-xs text-rose-600 dark:text-rose-400" role="alert">{error}</p>
		{/if}

		<div class="mt-5 flex justify-end gap-2">
			<button
				type="button"
				class="min-h-10 rounded-full px-4 text-sm font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
				disabled={saving}
				onclick={onClose}
			>Cancel</button>
			<button
				type="submit"
				class="min-h-10 rounded-full bg-stone-900 px-4 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white"
				disabled={saving}
			>{saving ? 'Saving…' : 'Save changes'}</button>
		</div>
	</form>
</div>
