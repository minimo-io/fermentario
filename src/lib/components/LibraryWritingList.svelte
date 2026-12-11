<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import { dayLocale } from '$lib/dates';
	import type { Note, NoteCursor } from '$lib/types';
	import { isGeneratedWritingTitle, writingTitleFromText } from '$lib/writing-title';
	import { loading } from '$lib/loading.svelte';
	import { showToast } from '$lib/toast.svelte';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	type Props = {
		adding?: boolean;
		onError: (message: string) => void;
		lang?: string;
	};
	let { adding = $bindable(false), onError, lang = 'en' }: Props = $props();

	const PAGE_SIZE = 100;
	let notes = $state<Note[]>([]);
	let hasMore = $state(false);
	let nextCursor = $state<NoteCursor | null>(null);
	let loadingMore = $state(false);
	let title = $state('');
	let idea = $state('');
	let saving = $state(false);
	let error = $state('');
	let ideaField = $state<HTMLTextAreaElement | null>(null);

	onMount(() => {
		void load();
	});

	$effect(() => {
		if (!adding) return;
		void tick().then(() => ideaField?.focus());
	});

	async function load(append = false) {
		if (append) loadingMore = true;
		try {
			const query = new URLSearchParams({ kind: 'writing', limit: String(PAGE_SIZE) });
			if (append && nextCursor) {
				query.set('before', String(nextCursor.created_at));
				query.set('before_id', nextCursor.id);
			}
			const response = await loading.track(fetch(`/api/notes?${query}`));
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data?.error ?? 'Could not load the writing list.');
			const page = Array.isArray(data.notes) ? (data.notes as Note[]) : [];
			if (append) {
				const seen = new Set(notes.map((note) => note.id));
				notes = [...notes, ...page.filter((note) => !seen.has(note.id))];
			} else {
				notes = page;
			}
			hasMore = Boolean(data.hasMore);
			nextCursor = data.nextCursor ?? null;
		} catch (cause) {
			onError((cause as Error)?.message ?? 'Could not load the writing list.');
		} finally {
			loadingMore = false;
		}
	}

	async function create() {
		const text = idea.trim();
		if (!text || saving) return;
		saving = true;
		error = '';
		try {
			const response = await fetch('/api/notes', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ kind: 'writing', title: title.trim(), content: text })
			});
			const data = await response.json().catch(() => ({}));
			if (!response.ok || !data.note) throw new Error(data?.error ?? 'Could not save the writing idea.');
			notes = [data.note as Note, ...notes.filter((note) => note.id !== data.note.id)];
			idea = '';
			title = '';
			adding = false;
			showToast('Writing idea added.', 'success');
		} catch (cause) {
			error = (cause as Error)?.message ?? 'Could not save the writing idea.';
		} finally {
			saving = false;
		}
	}

	function close() {
		if (!saving) adding = false;
	}
</script>

<section class="mb-5" aria-labelledby="writing-list-heading">
	<h2 id="writing-list-heading" class="mb-2 text-xs font-medium uppercase tracking-widest text-stone-400 dark:text-stone-500">Writing list</h2>
	{#if notes.length}
		<ul class="space-y-2">
			{#each notes as note (note.id)}
				{@const titleText = note.rawContent ?? note.content}
				{@const title = note.kind === 'writing' && (!note.title || isGeneratedWritingTitle(note.title, titleText))
					? writingTitleFromText(titleText)
					: note.title}
				<li class="rounded-2xl border border-stone-200 bg-white px-4 py-2.5 dark:border-stone-800 dark:bg-stone-900">
					<a href="/admin/notes/{encodeURIComponent(note.id)}" class="block min-w-0">
						{#if title}
							<p class="truncate text-sm font-medium text-stone-800 dark:text-stone-200">{title}</p>
						{/if}
						<p class="mt-0.5 truncate text-xs text-stone-400 dark:text-stone-500">{note.content.replace(/\s+/g, ' ').trim()}</p>
						<p class="mt-1 text-[10px] tabular-nums text-stone-400 dark:text-stone-500">
							{new Date(note.created_at).toLocaleDateString(dayLocale(lang), { day: 'numeric', month: 'short', year: 'numeric' })}
						</p>
					</a>
				</li>
			{/each}
		</ul>
		{#if hasMore}
			<button
				type="button"
				class="mt-2 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-50 dark:text-stone-300 dark:hover:bg-stone-800"
				disabled={loadingMore}
				onclick={() => void load(true)}
			>{#if loadingMore}<LoaderCircle class="h-3.5 w-3.5 animate-spin" />{/if}Load more</button>
		{/if}
	{:else}
		<p class="text-sm text-stone-400 dark:text-stone-500">No writing ideas yet.</p>
	{/if}
</section>

{#if adding}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-stone-900/40 p-4 backdrop-blur-md"
		role="dialog"
		aria-modal="true"
		aria-label="Add writing idea"
		tabindex="-1"
		onclick={(event) => { if (event.target === event.currentTarget) close(); }}
		onkeydown={(event) => { if (event.key === 'Escape') close(); }}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<form
			class="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl dark:bg-stone-900"
			onsubmit={(event) => { event.preventDefault(); void create(); }}
			transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}
		>
			<div class="flex items-start justify-between gap-3">
				<div>
					<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Add writing idea</h2>
					<p class="mt-1 text-xs text-stone-500 dark:text-stone-400">The idea also appears in your notes feed.</p>
				</div>
				<button type="button" class="-mr-2 -mt-2 grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Close" disabled={saving} onclick={close}>&times;</button>
			</div>
			<label class="block text-xs font-medium text-stone-600 dark:text-stone-300">
				Title (optional)
				<input
					class="mt-1 w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-sm dark:border-stone-700"
					type="text"
					maxlength="120"
					bind:value={title}
					disabled={saving}
				/>
			</label>
			<label class="block text-xs font-medium text-stone-600 dark:text-stone-300">
				Writing idea
				<textarea
					class="mt-1 w-full resize-y rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-sm dark:border-stone-700"
					rows="5"
					required
					bind:value={idea}
					bind:this={ideaField}
					disabled={saving}
					placeholder="What do you want to write about?"
				></textarea>
			</label>
			<p class="-mt-1 text-[11px] leading-snug text-stone-400 dark:text-stone-500">If blank, the first paragraph becomes the title, up to 60 characters.</p>
			{#if error}<p class="text-xs text-rose-600 dark:text-rose-400" role="alert">{error}</p>{/if}
			<div class="flex justify-end gap-2">
				<button type="button" class="rounded-full px-3 py-2 text-sm text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" disabled={saving} onclick={close}>Cancel</button>
				<button type="submit" class="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-stone-700 dark:hover:bg-stone-600" disabled={!idea.trim() || saving}>
					{#if saving}<LoaderCircle class="h-4 w-4 animate-spin" />{/if}{saving ? 'Saving…' : 'Add idea'}
				</button>
			</div>
		</form>
	</div>
{/if}
