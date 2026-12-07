<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import TagChip from '$lib/components/TagChip.svelte';
	import VideoPill from '$lib/components/VideoPill.svelte';
	import NoteLinkPills from '$lib/components/NoteLinkPills.svelte';
	import NoteCover from '$lib/components/NoteCover.svelte';
	import { renderNoteContent } from '$lib/note-links';
	import { createNoteFold } from '$lib/note-fold.svelte';
	import type { Note } from '$lib/types';
	import { onMount, tick } from 'svelte';
	import { showToast } from '$lib/toast.svelte';

	// ONE rendering of a note for the note rows and the two note pages: admin
	// list, admin note page, public note page. Fixed order everywhere:
	// cover -> title -> linked pills -> markdown body -> tags -> video.
	// The body folds the same way on every one of them.
	// `variant` changes the title size and the cover presentation.
	// The public index is NOT a body surface: it lists title or excerpt only.
	type Props = {
		note: Note;
		variant?: 'row' | 'page';
		publicUi?: boolean;
		preview?: boolean;
		showCover?: boolean;
		removableTags?: boolean;
		onRemoveTag?: (tag: string) => void;
		lang?: string;
	};
	let {
		note,
		variant = 'row',
		publicUi = false,
		preview = false,
		showCover = true,
		removableTags = false,
		onRemoveTag
	}: Props = $props();

	const fold = createNoteFold();
	const html = $derived(renderNoteContent(note.content, note.linkedNotes, { publicUi, headings: variant === 'page' && !preview, noteId: preview ? undefined : note.id }));

	function headingActions(node: HTMLElement) {
		const click = async (event: MouseEvent) => {
			const button = (event.target as Element).closest<HTMLButtonElement>('.heading-copy');
			if (!button || !node.contains(button)) return;
			event.preventDefault();
			const url = new URL(`${publicUi ? '/notes' : '/admin/notes'}/${encodeURIComponent(note.id)}`, window.location.origin);
			url.hash = button.dataset.heading ?? '';
			try {
				await navigator.clipboard.writeText(url.href);
				showToast('Heading link copied.', 'success');
			} catch {
				showToast('Could not copy the heading link.');
			}
		};
		node.addEventListener('click', click);
		return { destroy: () => node.removeEventListener('click', click) };
	}

	onMount(() => {
		if (variant !== 'page' || preview) return;
		const openHeading = async () => {
			let id: string;
			try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
			if (!id) return;
			await tick();
			const heading = fold.textEls[note.id]?.querySelector<HTMLElement>('[id]');
			const target = Array.from(fold.textEls[note.id]?.querySelectorAll<HTMLElement>('[id]') ?? []).find((el) => el.id === id);
			if (!heading || !target) return;
			if (fold.collapsed[note.id]) {
				await fold.toggle(note.id);
				await tick();
			}
			target.scrollIntoView({ block: 'start' });
		};
		void openHeading();
		window.addEventListener('hashchange', openHeading);
		return () => window.removeEventListener('hashchange', openHeading);
	});
</script>

{#if note.coverId && showCover}
	<NoteCover coverId={note.coverId} {variant} />
{/if}

{#if note.icon}
	{#if variant === 'page'}
		<div class="mb-1 text-3xl leading-none" aria-hidden="true">{note.icon}</div>
	{:else}
		<div class="mb-0.5 text-lg leading-none" aria-hidden="true">{note.icon}</div>
	{/if}
{/if}

{#if note.title}
	{#if variant === 'page'}
		<h2 class="mb-1 text-lg font-semibold leading-snug text-stone-900 dark:text-stone-100">{note.title}</h2>
	{:else}
		<p class="mb-0.5 text-[15px] font-semibold leading-snug text-stone-900 dark:text-stone-100">{note.title}</p>
	{/if}
{/if}

{#if (note.linkedNotes?.length ?? 0) > 0}
	<div class="mb-1.5"><NoteLinkPills links={note.linkedNotes ?? []} {publicUi} /></div>
{/if}

{#if !preview && (fold.collapsed[note.id] || fold.foldable[note.id])}
	<div
		bind:this={fold.foldEls[note.id]}
		class="transition-[max-height] duration-[180ms] ease-out motion-reduce:transition-none {fold.maxHeights[note.id] !== undefined || fold.collapsed[note.id]
			? 'overflow-hidden'
			: ''}"
		style:max-height={fold.maxHeights[note.id]}
		ontransitionend={(e) => fold.finishFold(note.id, e)}
	>
		<!-- The fold lives on a small chevron, never on the text: the body
		must stay selectable and copyable everywhere. The chevron stays under
		one text line so the one-line max-height cap never clips it. -->
		<div class="flex items-start">
			<button
				type="button"
				class="-ml-1 mt-px grid h-5 w-5 shrink-0 place-items-center rounded text-stone-400 hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-stone-800 dark:hover:text-stone-300"
				aria-label={fold.collapsed[note.id] ? 'Expand note' : 'Collapse note'}
				aria-expanded={fold.collapsed[note.id] ? 'false' : 'true'}
				onclick={() => void fold.toggle(note.id)}
			>
				<ChevronDown
					class="h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none {fold.collapsed[note.id]
						? '-rotate-90'
						: ''}"
				/>
			</button>
			<div
				use:headingActions
				bind:this={fold.textEls[note.id]}
				class="note-markdown min-w-0 flex-1 whitespace-normal text-[15px] leading-snug text-stone-800 dark:text-stone-200 {note.monospace ? 'font-mono' : ''} {fold.collapsed[
					note.id
				] && !fold.unclamped[note.id]
					? 'line-clamp-1'
					: ''}"
			>
				{@html html}
			</div>
		</div>
	</div>
{:else}
	<div
		use:headingActions
		bind:this={fold.textEls[note.id]}
		class="note-markdown whitespace-normal text-[15px] leading-snug text-stone-800 dark:text-stone-200 {note.monospace ? 'font-mono' : ''}">{@html html}</div>
{/if}

<style>
	/* Preserve line breaks in paragraph text, not the formatting newlines
	   emitted between Markdown block and list elements. */
	:global(.note-markdown p) { white-space: pre-line; }
	:global(.note-markdown > * + *) {
		margin-top: 0.65em;
	}
	:global(.note-markdown h1),
	:global(.note-markdown h2),
	:global(.note-markdown h3),
	:global(.note-markdown h4),
	:global(.note-markdown h5),
	:global(.note-markdown h6) {
		font-weight: 700;
		line-height: 1.25;
		margin-top: 0.85em;
	}
	:global(.note-markdown h1) { font-size: 1.45em; }
	:global(.note-markdown h2) { font-size: 1.3em; }
	:global(.note-markdown h3) { font-size: 1.15em; }
	:global(.note-markdown .heading-copy) {
		margin-left: 0.25em;
		color: #78716c;
		opacity: 0;
	}
	:global(.note-markdown h1:hover .heading-copy),
	:global(.note-markdown h2:hover .heading-copy),
	:global(.note-markdown h3:hover .heading-copy),
	:global(.note-markdown h4:hover .heading-copy),
	:global(.note-markdown h5:hover .heading-copy),
	:global(.note-markdown h6:hover .heading-copy),
	:global(.note-markdown .heading-copy:focus-visible) { opacity: 1; }
	@media (hover: none) {
		:global(.note-markdown .heading-copy) { opacity: 1; }
	}
	:global(.note-markdown ul) { list-style: disc; padding-left: 1.5em; }
	:global(.note-markdown ol) { list-style: decimal; padding-left: 1.5em; }
	:global(.note-markdown li + li) { margin-top: 0.2em; }
	:global(.note-markdown blockquote) {
		border-left: 3px solid #a8a29e;
		padding-left: 0.8em;
		color: #78716c;
	}
	:global(.dark .note-markdown blockquote) { border-color: #57534e; color: #a8a29e; }
	:global(.note-markdown code) {
		border-radius: 0.25rem;
		background: rgb(120 113 108 / 12%);
		padding: 0.08em 0.25em;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.9em;
	}
	:global(.note-markdown pre) {
		overflow-x: auto;
		border-radius: 0.5rem;
		background: rgb(120 113 108 / 12%);
		padding: 0.75em;
	}
	:global(.note-markdown pre code) { background: transparent; padding: 0; }
	:global(.note-markdown table) {
		display: block;
		max-width: 100%;
		overflow-x: auto;
		border-collapse: collapse;
		white-space: normal;
	}
	:global(.note-markdown th),
	:global(.note-markdown td) {
		border: 1px solid #d6d3d1;
		padding: 0.3em 0.55em;
		text-align: left;
	}
	:global(.dark .note-markdown th),
	:global(.dark .note-markdown td) { border-color: #44403c; }
	:global(.note-markdown img) { max-width: 100%; height: auto; border-radius: 0.5rem; }
	:global(.note-markdown .contains-task-list) { list-style: none; padding-left: 0; }
	:global(.note-markdown .task-list-item-checkbox) { margin-right: 0.45em; }
</style>

{#if note.tags?.length}
	<div class="mt-2 flex flex-wrap gap-1">
		{#each note.tags as tag (tag)}
			{#if removableTags && onRemoveTag}
				<TagChip {tag} picker={!publicUi} onRemove={(t) => onRemoveTag(t)} />
			{:else}
				<TagChip {tag} picker={!publicUi} />
			{/if}
		{/each}
	</div>
{/if}

{#if note.video}
	<div class="mt-2"><VideoPill id={note.video} /></div>
{/if}
