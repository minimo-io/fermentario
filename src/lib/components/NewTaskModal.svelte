<script lang="ts">
	import { browser } from '$app/environment';
	import { tick } from 'svelte';
	import { fade, slide } from 'svelte/transition';
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';
	import DraftConflictDialog from '$lib/components/DraftConflictDialog.svelte';
	import DraftPill from '$lib/components/DraftPill.svelte';
	import { drafts } from '$lib/drafts.svelte';
	import { newTaskDraftId, sameValues } from '$lib/draft-storage';
	import { fileToPhotoUrl } from '$lib/stock-photo';
	import { motionMs } from '$lib/motion';
	import type { TodoGroup, TodoItem } from '$lib/types';

	type Props = {
		group: TodoGroup;
		widthClass?: string;
		onClose: () => void;
		/** Creates the task. Returns the item, or null when creation failed. */
		onCreate: (text: string, video: string, photo: string | null) => Promise<TodoItem | null>;
	};
	let { group, widthClass = 'max-w-2xl', onClose, onCreate }: Props = $props();

	// The draft is the shared task draft under a synthetic per-group id, so
	// Escape, navigation or another device all reopen the same unsaved task.
	// svelte-ignore state_referenced_locally
	const draftId = newTaskDraftId(group.id);
	// svelte-ignore state_referenced_locally
	const base = { text: '', video: '', group: group.id };
	// svelte-ignore state_referenced_locally
	const opened = browser ? drafts.open('task', draftId, base) : null;
	let text = $state(typeof opened?.values?.text === 'string' ? opened.values.text : '');
	let video = $state(typeof opened?.values?.video === 'string' ? opened.values.video : '');
	let photo = $state<string | null>(typeof opened?.values?.cover === 'string' ? opened.values.cover : null);
	let field = $state<HTMLTextAreaElement | null>(null);
	let saving = $state(false);
	let detailsOpen = $state(false);
	let error = $state('');
	let savedChanged = $state(opened?.savedChanged ?? false);
	const conflict = $derived(drafts.conflict('task', draftId));
	const values = () => ({ text, video, group: group.id, ...(photo ? { cover: photo } : {}) });
	const dirty = $derived(!sameValues(values(), base));
	const hasDraft = $derived(dirty || drafts.has('task', draftId));

	$effect(() => {
		if (!field) return;
		field.focus();
		field.setSelectionRange(field.value.length, field.value.length);
		autosize();
	});

	$effect(() => {
		void text;
		autosize();
	});

	function autosize() {
		if (!field) return;
		field.style.height = 'auto';
		field.style.height = `${field.scrollHeight}px`;
	}

	function toggleDetails() {
		detailsOpen = !detailsOpen;
		if (detailsOpen) field?.blur();
		else {
			void tick().then(() => {
				field?.focus();
				field?.setSelectionRange(field.value.length, field.value.length);
			});
		}
	}

	function persist() {
		if (sameValues(values(), base)) {
			if (drafts.has('task', draftId)) drafts.clear('task', draftId);
			return;
		}
		drafts.write('task', draftId, base, values());
	}

	function resetFields() {
		text = '';
		video = '';
		photo = null;
		savedChanged = false;
		void tick().then(() => field?.focus());
	}

	function discard() {
		if (saving) return;
		drafts.clear('task', draftId);
		error = '';
		resetFields();
	}

	function useSaved() {
		drafts.clear('task', draftId);
		resetFields();
	}

	function useOtherDraft() {
		const remote = drafts.useRemote('task', draftId);
		if (!remote) return;
		text = typeof remote.text === 'string' ? remote.text : '';
		video = typeof remote.video === 'string' ? remote.video : '';
		photo = typeof remote.cover === 'string' ? remote.cover : null;
		savedChanged = false;
	}

	async function pickPhoto(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || saving) return;
		try {
			photo = await fileToPhotoUrl(file);
			error = '';
			persist();
		} catch {
			error = 'Could not read the image.';
		}
	}

	async function create() {
		if (saving || !text.trim()) return;
		saving = true;
		error = '';
		try {
			const item = await onCreate(text, video.trim(), photo);
			if (!item) return;
			drafts.clear('task', draftId);
			onClose();
		} finally {
			saving = false;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && !saving) onClose();
	}

	function createShortcut(event: KeyboardEvent) {
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void create();
	}
</script>

<div
	class="fixed inset-0 z-50 flex h-dvh min-h-0 flex-col bg-white dark:bg-stone-900"
	role="dialog"
	aria-modal="true"
	aria-label="New task"
	tabindex="-1"
	onkeydown={handleKeydown}
	transition:fade={{ duration: 150 }}
>
	<div class="mx-auto flex w-full {widthClass} items-center justify-between gap-2 px-6 pt-6">
		<button
			type="button"
			class="inline-flex shrink-0 items-center gap-2 rounded-full border border-stone-300 px-4 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
			disabled={saving}
			onclick={onClose}
		><X class="h-3.5 w-3.5" /> Close</button>
		<div class="flex min-w-0 items-center justify-center gap-2 text-center">
			<h2 class="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">New task in {group.name}</h2>
			{#if hasDraft}<DraftPill syncing={drafts.syncing('task', draftId)} />{/if}
		</div>
		<button
			type="button"
			class="shrink-0 rounded-full bg-stone-900 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-stone-700"
			disabled={!text.trim() || saving}
			onclick={() => void create()}
		>{saving ? 'Creating…' : 'Create'}</button>
	</div>

	<div class="mx-auto flex min-h-0 w-full {widthClass} flex-1 flex-col px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4">
		<section class="min-h-0 w-full flex-1 overflow-y-auto" aria-label="Task details">
			<button
				type="button"
				class="flex min-h-10 w-full items-center justify-between text-xs font-medium text-stone-500 dark:text-stone-400"
				aria-expanded={detailsOpen}
				disabled={saving}
				onclick={toggleDetails}
			>
				<span>{detailsOpen ? 'Hide details' : 'YouTube URL and image'}</span>
				<ChevronDown class="h-4 w-4 transition-transform duration-200 motion-reduce:transition-none {detailsOpen ? 'rotate-180' : ''}" />
			</button>
			{#if detailsOpen}
				<div class="min-h-0 shrink-0 overflow-y-auto" transition:slide={{ duration: motionMs(180) }}>
					<div class="space-y-3">
						<div>
							<label class="block text-xs font-medium text-stone-500 dark:text-stone-400" for="new-task-video">YouTube URL (optional)</label>
							<input
								id="new-task-video"
								class="mt-1 w-full rounded-xl border border-stone-200 bg-white p-3 text-base text-stone-800 outline-none placeholder:text-stone-400 focus:border-stone-400 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200 dark:placeholder:text-stone-500 dark:focus:border-stone-600"
								aria-label="YouTube URL"
								value={video}
								disabled={saving}
								oninput={(e) => { video = e.currentTarget.value; persist(); }}
								onkeydown={createShortcut}
								placeholder="https://www.youtube.com/watch?v=…"
								inputmode="url"
							/>
						</div>
						<div>
							<span class="block text-xs font-medium text-stone-500 dark:text-stone-400">Image (optional)</span>
							{#if photo}
								<div class="mt-1 flex items-start gap-2">
									<img src={photo} alt="" class="h-20 w-28 rounded-xl object-cover" />
									<button
										type="button"
										class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-rose-600 dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-rose-400"
										aria-label="Remove task image"
										disabled={saving}
										onclick={() => { photo = null; persist(); }}
									><X class="h-4 w-4" /></button>
								</div>
							{:else}
								<label class="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800">
									<ImagePlus class="h-3.5 w-3.5" /> Choose image
									<input type="file" accept="image/*" class="sr-only" disabled={saving} onchange={pickPhoto} />
								</label>
							{/if}
						</div>
					</div>
				</div>
			{/if}
			<textarea
				bind:this={field}
				rows="3"
				class="mt-3 max-h-[50dvh] min-h-24 w-full resize-none rounded-xl border border-stone-200 bg-white p-3 text-base leading-snug text-stone-800 outline-none placeholder:text-stone-400 focus:border-stone-400 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200 dark:placeholder:text-stone-500 dark:focus:border-stone-600"
				placeholder="Describe the task… (#tags work anywhere)"
				aria-label="Task text"
				value={text}
				disabled={saving}
				oninput={(e) => { text = e.currentTarget.value; persist(); }}
				onkeydown={createShortcut}
			></textarea>
			{#if error}<p class="mt-3 text-xs text-rose-500" role="alert">{error}</p>{/if}
			<div class="mt-4 flex items-center justify-between gap-2">
				{#if dirty}
					<button
						type="button"
						class="rounded-full px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
						disabled={saving}
						onclick={discard}
					>Discard draft</button>
				{:else}
					<span></span>
				{/if}
				<p class="text-[11px] text-stone-400 dark:text-stone-500">Esc keeps the draft · ⌘↵ creates</p>
			</div>
		</section>
	</div>

	{#if conflict}
		<DraftConflictDialog
			title="Draft from another device"
			message="Another device saved a newer draft for this new task. Keep your version, or load the other draft?"
			keepLabel="Keep mine"
			otherLabel="Use other draft"
			topmost
			onKeep={() => drafts.keepLocal('task', draftId)}
			onOther={useOtherDraft}
		/>
	{:else if savedChanged}
		<DraftConflictDialog
			title="The draft changed elsewhere"
			message="This draft no longer matches the version it started from. Keep editing your draft, or start from an empty form?"
			keepLabel="Keep my draft"
			otherLabel="Start empty"
			topmost
			onKeep={() => (savedChanged = false)}
			onOther={useSaved}
		/>
	{/if}
</div>
