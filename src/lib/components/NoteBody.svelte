<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';
	import TagChip from '$lib/components/TagChip.svelte';
	import VideoPill from '$lib/components/VideoPill.svelte';
	import NoteLinkPills from '$lib/components/NoteLinkPills.svelte';
	import NoteCover from '$lib/components/NoteCover.svelte';
	import NoteAudio from '$lib/components/NoteAudio.svelte';
	import { getNoteHeadings, renderNoteContent, type NoteHeading } from '$lib/note-links';
	import { createNoteFold } from '$lib/note-fold.svelte';
	import type { Note, NoteTextHighlight } from '$lib/types';
	import type { Snippet } from 'svelte';
	import { onMount, tick } from 'svelte';
	import { showToast } from '$lib/toast.svelte';
	import { fade, slide } from 'svelte/transition';
	import { motionMs } from '$lib/motion';
	import { miniApps } from '$lib/mini-apps.svelte';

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
		showAudio?: boolean;
		removableTags?: boolean;
		enableHighlights?: boolean;
		toolbar?: Snippet;
		onRemoveTag?: (tag: string) => void;
		lang?: string;
	};
	let {
		note,
		variant = 'row',
		publicUi = false,
		preview = false,
		showCover = true,
		showAudio = true,
		removableTags = false,
		enableHighlights = false,
		toolbar,
		onRemoveTag
	}: Props = $props();
	let contentsOpen = $state(true);
	let contentsEl = $state<HTMLElement | null>(null);
	let stickyContentsVisible = $state(false);
	let stickyContentsDismissed = $state(false);
	let contentsModalOpen = $state(false);
	let collapsedHeadings = $state<Record<string, boolean>>({});
	type SavedHighlight = NoteTextHighlight;
	type HighlightAction = { quote: string; prefix: string; suffix: string; top: number; left: number; removeId?: string };
	let savedHighlights = $state<SavedHighlight[]>([]);
	let highlightAction = $state<HighlightAction | null>(null);

	type HeadingItem = NoteHeading & { children: HeadingItem[] };
	const headings = $derived.by(() => {
		if (variant !== 'page' || preview) return [];
		const roots: HeadingItem[] = [];
		const stack: HeadingItem[] = [];
		for (const heading of getNoteHeadings(note.content, note.linkedNotes)) {
			const item: HeadingItem = { ...heading, children: [] };
			while (stack.length && stack.at(-1)!.level >= item.level) stack.pop();
			if (stack.length) stack.at(-1)!.children.push(item);
			else roots.push(item);
			stack.push(item);
		}
		return roots;
	});
	function countHeadingItems(items: HeadingItem[]): number {
		return items.reduce((total, item) => total + 1 + countHeadingItems(item.children), 0);
	}
	const headingCount = $derived(countHeadingItems(headings));

	async function openHeading(id: string) {
		if (!id) return;
		await tick();
		const target = Array.from(fold.textEls[note.id]?.querySelectorAll<HTMLElement>('[id]') ?? []).find((el) => el.id === id);
		if (!target) return;
		if (fold.collapsed[note.id]) {
			await fold.toggle(note.id);
			await tick();
		}
		target.scrollIntoView({
			block: 'start',
			behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
		});
	}

	function navigateToHeading(id: string) {
		if (!id) return;
		const url = new URL(window.location.href);
		url.hash = id;
		if (url.href !== window.location.href) history.pushState(null, '', url);
		void openHeading(id);
	}

	function onModalContentsClick(event: MouseEvent) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-note-heading]');
		if (!link) return;
		event.preventDefault();
		let id = link.dataset.noteHeading || link.hash.slice(1);
		try { id = decodeURIComponent(id); } catch {}
		if (!id) return;
		contentsModalOpen = false;
		navigateToHeading(id);
	}

	$effect(() => {
		const el = contentsEl;
		if (variant !== 'page' || preview || headingCount <= 1 || !el) {
			stickyContentsVisible = false;
			stickyContentsDismissed = false;
			return;
		}
		const observer = new IntersectionObserver(([entry]) => {
			if (!entry) return;
			if (entry.isIntersecting) {
				stickyContentsVisible = false;
				stickyContentsDismissed = false;
			} else if (entry.boundingClientRect.top < 0 && !stickyContentsDismissed) {
				stickyContentsVisible = true;
			}
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	$effect(() => {
		if (!contentsModalOpen) return;
		const onKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') contentsModalOpen = false;
		};
		window.addEventListener('keydown', onKeydown);
		return () => window.removeEventListener('keydown', onKeydown);
	});

	function contentsStorageKey() {
		return `ferm:note-contents:${note.id}`;
	}

	function headingCollapseStorageKey() {
		return `ferm:note-contents-collapsed:${note.id}`;
	}

	$effect(() => {
		const key = headingCollapseStorageKey();
		try {
			const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
			collapsedHeadings = Array.isArray(saved)
				? Object.fromEntries(saved.filter((id): id is string => typeof id === 'string').map((id) => [id, true]))
				: {};
		} catch {
			collapsedHeadings = {};
		}
	});

	const fold = createNoteFold();
	const contentEl = $derived(fold.textEls[note.id] ?? null);
	const html = $derived(renderNoteContent(note.content, note.linkedNotes, { publicUi, headings: variant === 'page' && !preview, noteId: preview ? undefined : note.id }));

	$effect(() => {
		if (variant !== 'page' || preview || publicUi) return;
		const noteId = note.id;
		miniApps.setCurrentNoteContext({
			id: noteId,
			title: note.title || 'Untitled note',
			content: String(note.content ?? '').slice(0, 900)
		});
		return () => miniApps.clearCurrentNoteContext(noteId);
	});

	$effect(() => {
		if (variant !== 'row' || publicUi) return;
		const highlights = note.highlights ?? [];
		savedHighlights = highlights;
		if (highlights.length === 0) return;
		// List rows receive highlight anchors with their note data. Apply after
		// Markdown has reached the DOM so the same quote matching works as on
		// the full note page.
		void html;
		void tick().then(() => applyHighlightMarks());
	});

	$effect(() => {
		// The fold measurement can swap the body element after marks were first
		// applied: foldable notes remount through the fold branch with fresh
		// {@html} markup, which would leave long notes unhighlighted in lists.
		// Re-apply whenever the content element identity or the saved set changes.
		if (!contentEl || savedHighlights.length === 0) return;
		void tick().then(() => applyHighlightMarks());
	});

	function highlightsEnabled() {
		return enableHighlights && variant === 'page' && !preview;
	}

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
		try {
			contentsOpen = localStorage.getItem(contentsStorageKey()) !== 'closed';
		} catch {
			// Keep the default open state when browser storage is unavailable.
		}
		if (variant !== 'page' || preview) return;
		const openHash = () => {
			let id: string;
			try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
			void openHeading(id);
		};
		const onContentsClick = (event: MouseEvent) => {
			if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-note-heading]');
			if (!link || !node?.contains(link)) return;
			let id = link.dataset.noteHeading || link.hash.slice(1);
			try { id = decodeURIComponent(id); } catch {}
			if (!id) return;
			event.preventDefault();
			const url = new URL(window.location.href);
			url.hash = id;
			if (url.href !== window.location.href) history.pushState(null, '', url);
			void openHeading(id);
		};
		const node = document.querySelector<HTMLElement>(`[data-note-contents="${CSS.escape(note.id)}"]`);
		if (!node) return;
		node.addEventListener('click', onContentsClick);
		openHash();
		window.addEventListener('hashchange', openHash);
		window.addEventListener('popstate', openHash);
		return () => {
			node.removeEventListener('click', onContentsClick);
			window.removeEventListener('hashchange', openHash);
			window.removeEventListener('popstate', openHash);
		};
	});

	function toggleContents() {
		contentsOpen = !contentsOpen;
		try {
			localStorage.setItem(contentsStorageKey(), contentsOpen ? 'open' : 'closed');
		} catch {
			// The index still works for this page when browser storage is unavailable.
		}
	}

	function toggleHeading(headingId: string) {
		collapsedHeadings[headingId] = !collapsedHeadings[headingId];
		try {
			const collapsed = Object.entries(collapsedHeadings)
				.filter(([, isCollapsed]) => isCollapsed)
				.map(([id]) => id);
			localStorage.setItem(headingCollapseStorageKey(), JSON.stringify(collapsed));
		} catch {
			// The disclosure still works on this page when browser storage is unavailable.
		}
	}

	$effect(() => {
		// Row lists own their highlights via note.highlights (see the row effect
		// above); clearing them here would wipe whatever that effect just set.
		if (variant === 'row') return;
		const noteId = note.id;
		const enabled = highlightsEnabled();
		highlightAction = null;
		savedHighlights = [];
		if (!enabled) return;

		const controller = new AbortController();
		const applySavedHighlights = async () => {
			try {
				const response = await fetch(`/api/notes/${encodeURIComponent(noteId)}/highlights`, {
					signal: controller.signal
				});
				if (!response.ok) return;
				const data = await response.json() as { highlights?: SavedHighlight[] };
				if (controller.signal.aborted) return;
				savedHighlights = data.highlights ?? [];
				await tick();
				if (!controller.signal.aborted) applyHighlightMarks();
			} catch {
				// A note change aborts the old request; highlight loading stays quiet on errors.
			}
		};
		void applySavedHighlights();
		return () => controller.abort();
	});

	function highlightSelection(node: HTMLElement) {
		const selection = window.getSelection();
		const quote = selection?.toString() ?? '';
		const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
		if (!quote.trim() || !range || !node.contains(range.commonAncestorContainer)) {
			// Clicking a saved mark can clear the browser selection. Keep its
			// removal action until another valid text selection replaces it.
			if (!highlightAction?.removeId) highlightAction = null;
			return;
		}
		const rect = range.getBoundingClientRect();
		const before = document.createRange();
		before.selectNodeContents(node);
		before.setEnd(range.startContainer, range.startOffset);
		const after = document.createRange();
		after.selectNodeContents(node);
		after.setStart(range.endContainer, range.endOffset);
		highlightAction = {
			quote,
			prefix: before.toString().slice(-64),
			suffix: after.toString().slice(0, 64),
			top: Math.max(8, rect.top - 48),
			left: Math.max(8, Math.min(window.innerWidth - 152, rect.left + rect.width / 2 - 72))
		};
	}

	function highlightEvents(node: HTMLElement) {
		if (!highlightsEnabled()) return;
		const showSelectionAction = () => highlightSelection(node);
		const onClick = (event: MouseEvent) => {
			const target = event.target;
			if (!(target instanceof Element)) return;
			const mark = target.closest<HTMLElement>('mark[data-note-highlight]');
			if (!mark || !node.contains(mark)) return;
			event.preventDefault();
			event.stopPropagation();
			const rect = mark.getBoundingClientRect();
			highlightAction = {
				quote: mark.textContent ?? '',
				prefix: '',
				suffix: '',
				removeId: mark.dataset.noteHighlight ?? '',
				top: Math.max(8, rect.top - 48),
				left: Math.max(8, Math.min(window.innerWidth - 152, rect.left + rect.width / 2 - 72))
			};
		};
		node.addEventListener('mouseup', showSelectionAction);
		node.addEventListener('touchend', showSelectionAction);
		node.addEventListener('keyup', showSelectionAction);
		node.addEventListener('click', onClick);
		document.addEventListener('selectionchange', showSelectionAction);
		window.addEventListener('resize', showSelectionAction);
		applyHighlightMarks(node);
		return {
			destroy() {
				node.removeEventListener('mouseup', showSelectionAction);
				node.removeEventListener('touchend', showSelectionAction);
				node.removeEventListener('keyup', showSelectionAction);
				node.removeEventListener('click', onClick);
				document.removeEventListener('selectionchange', showSelectionAction);
				window.removeEventListener('resize', showSelectionAction);
			}
		};
	}

	function textNodes(root: HTMLElement): { node: Text; start: number; end: number }[] {
		const result: { node: Text; start: number; end: number }[] = [];
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		let offset = 0;
		while (walker.nextNode()) {
			const node = walker.currentNode as Text;
			if (node.parentElement?.closest('.heading-copy')) continue;
			const start = offset;
			offset += node.data.length;
			result.push({ node, start, end: offset });
		}
		return result;
	}

	function applyHighlightMarks(root: HTMLElement | null = contentEl) {
		if (!root) return;
		for (const saved of savedHighlights) {
			if (root.querySelector(`mark[data-note-highlight="${CSS.escape(saved.id)}"]`)) continue;
			const nodes = textNodes(root);
			const text = nodes.map(({ node }) => node.data).join('');
			let match = -1;
			let bestScore = -1;
			let from = 0;
			while ((from = text.indexOf(saved.quote, from)) !== -1) {
				const prefix = text.slice(Math.max(0, from - saved.prefix.length), from);
				const suffix = text.slice(from + saved.quote.length, from + saved.quote.length + saved.suffix.length);
				let score = 0;
				for (let i = 1; i <= Math.min(prefix.length, saved.prefix.length); i++) {
					if (prefix.slice(-i) !== saved.prefix.slice(-i)) break;
					score++;
				}
				for (let i = 0; i < Math.min(suffix.length, saved.suffix.length); i++) {
					if (suffix[i] !== saved.suffix[i]) break;
					score++;
				}
				if (score > bestScore) { bestScore = score; match = from; }
				from += Math.max(1, saved.quote.length);
			}
			if (match < 0) continue;
			const startNode = nodes.find((entry) => match >= entry.start && match < entry.end);
			const endPosition = match + saved.quote.length;
			const endNode = nodes.find((entry) => endPosition > entry.start && endPosition <= entry.end);
			if (!startNode || !endNode) continue;
			const range = document.createRange();
			range.setStart(startNode.node, match - startNode.start);
			range.setEnd(endNode.node, endPosition - endNode.start);
			const mark = document.createElement('mark');
			mark.className = 'note-highlight';
			mark.dataset.noteHighlight = saved.id;
			mark.title = 'Saved highlight';
			mark.append(range.extractContents());
			range.insertNode(mark);
		}
	}

	async function saveHighlight() {
		if (!highlightAction) return;
		try {
			const response = await fetch(`/api/notes/${encodeURIComponent(note.id)}/highlights`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(highlightAction)
			});
			const data = await response.json();
			if (!response.ok) throw new Error(data.error ?? 'Could not save highlight.');
			savedHighlights = [...savedHighlights, data.highlight as SavedHighlight];
			highlightAction = null;
			window.getSelection()?.removeAllRanges();
			await tick();
			applyHighlightMarks();
			showToast('Highlight saved.', 'success');
		} catch (error) {
			showToast(error instanceof Error ? error.message : 'Could not save highlight.');
		}
	}

	async function removeHighlight() {
		const id = highlightAction?.removeId;
		if (!id || !contentEl) return;
		try {
			const response = await fetch(`/api/notes/${encodeURIComponent(note.id)}/highlights/${encodeURIComponent(id)}`, { method: 'DELETE' });
			if (!response.ok) throw new Error('Could not remove highlight.');
			const mark = contentEl.querySelector<HTMLElement>(`mark[data-note-highlight="${CSS.escape(id)}"]`);
			if (mark) mark.replaceWith(...Array.from(mark.childNodes));
			savedHighlights = savedHighlights.filter((highlight) => highlight.id !== id);
			highlightAction = null;
			showToast('Highlight removed.', 'success');
		} catch (error) {
			showToast(error instanceof Error ? error.message : 'Could not remove highlight.');
		}
	}
</script>

{#snippet foldToggle()}
	<button
		type="button"
		class="inline-flex h-6 items-center gap-1 rounded px-1 text-[11px] font-medium text-stone-400 hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-stone-800 dark:hover:text-stone-300"
		aria-label={fold.collapsed[note.id] ? 'Expand note' : 'Collapse note'}
		aria-expanded={fold.collapsed[note.id] ? 'false' : 'true'}
		onclick={() => void fold.toggle(note.id)}
	>
		<ChevronDown
			class="h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none {fold.collapsed[note.id]
				? '-rotate-90'
				: ''}"
		/>
		{#if fold.collapsed[note.id]}<span>Expand</span>{/if}
	</button>
{/snippet}

{#if toolbar}
	<div class="mb-2 flex min-h-7 items-center gap-2">
		{#if !preview && (fold.collapsed[note.id] || fold.foldable[note.id])}
			{@render foldToggle()}
		{/if}
		<div class="ml-auto flex min-w-0 items-center gap-2">
			{@render toolbar()}
		</div>
	</div>
{/if}

{#if note.coverId && showCover}
	<NoteCover coverId={note.coverId} {variant} />
{/if}

{#if note.audioId && showAudio && !preview}
	<NoteAudio audioId={note.audioId} {variant} />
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

{#if headingCount > 1}
	<nav bind:this={contentsEl} data-note-contents={note.id} class="my-4 rounded-xl border border-stone-200/80 bg-stone-50/80 px-4 py-3 dark:border-stone-800 dark:bg-stone-950/50" aria-label="Note contents">
		<button type="button" class="flex min-h-8 w-full items-center justify-between text-left text-[11px] font-semibold uppercase tracking-widest text-stone-500 dark:text-stone-400" aria-expanded={contentsOpen} onclick={toggleContents}>
			<span>Contents</span>
			<ChevronDown class="h-4 w-4 transition-transform duration-200 motion-reduce:transition-none {contentsOpen ? '' : '-rotate-90'}" />
		</button>
		{#if contentsOpen}
			<div class="pt-1" transition:slide={{ duration: motionMs(180) }}>
				{@render headingItems(headings)}
			</div>
		{/if}
	</nav>
{/if}

{#if stickyContentsVisible && !stickyContentsDismissed}
	<nav
		class="fixed inset-x-0 top-[calc(env(safe-area-inset-top)_+_0.5rem)] z-40 mx-auto max-w-4xl px-3"
		aria-label="Note contents"
		transition:slide={{ duration: motionMs(180) }}
	>
		<div class="flex items-center gap-2 rounded-2xl border border-stone-200 bg-white/95 p-2 shadow-lg backdrop-blur dark:border-stone-700 dark:bg-stone-900/95">
			<button
				type="button"
				class="flex min-h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-2 text-left hover:bg-stone-100 dark:hover:bg-stone-800"
				aria-haspopup="dialog"
				aria-label="Open note contents"
				onclick={() => (contentsModalOpen = true)}
			>
				<span class="min-w-0">
					<span class="block text-[10px] font-semibold uppercase tracking-widest text-stone-500 dark:text-stone-400">Contents</span>
					<span class="block truncate text-xs text-stone-700 dark:text-stone-200">Browse {headingCount} headings</span>
				</span>
				<ChevronDown class="h-4 w-4 shrink-0 text-stone-500 dark:text-stone-400" />
			</button>
			<button
				type="button"
				class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
				aria-label="Hide sticky contents"
				title="Hide contents"
				onclick={() => {
					stickyContentsDismissed = true;
					stickyContentsVisible = false;
				}}
			><X class="h-4 w-4" /></button>
		</div>
	</nav>
{/if}

{#if contentsModalOpen}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/35 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm dark:bg-black/55"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) contentsModalOpen = false;
		}}
		transition:fade={{ duration: motionMs(180) }}
	>
		<div
			class="flex h-full max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
			role="dialog"
			aria-modal="true"
			aria-label="Note contents"
			tabindex="-1"
			onclick={onModalContentsClick}
			onkeydown={(event) => {
				if (event.key === 'Escape') contentsModalOpen = false;
			}}
			transition:slide={{ duration: motionMs(180) }}
		>
			<div class="flex min-h-14 items-center justify-between border-b border-stone-200 px-4 dark:border-stone-800">
				<div class="min-w-0">
					<h2 class="text-xs font-semibold uppercase tracking-widest text-stone-800 dark:text-stone-100">Contents</h2>
					<p class="text-[11px] text-stone-500 dark:text-stone-400">{headingCount} headings</p>
				</div>
				<button
					type="button"
					class="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
					aria-label="Close contents"
					onclick={() => (contentsModalOpen = false)}
				><X class="h-4 w-4" /></button>
			</div>
			<nav class="min-h-0 flex-1 overflow-y-auto p-3" aria-label="Note headings">
				{@render headingItems(headings)}
			</nav>
		</div>
	</div>
{/if}

{#if !preview && (fold.collapsed[note.id] || fold.foldable[note.id])}
	<!-- The fold lives on its own compact control above the text, never on the
	text itself and never as a side column: the body stays selectable and keeps
	the full card width on mobile. -->
	{#if !toolbar}<div class="mb-0.5 flex items-center">{@render foldToggle()}</div>{/if}
	<div
		bind:this={fold.foldEls[note.id]}
		class="transition-[max-height] duration-[180ms] ease-out motion-reduce:transition-none {fold.maxHeights[note.id] !== undefined || fold.collapsed[note.id]
			? 'overflow-hidden'
			: ''}"
		style:max-height={fold.maxHeights[note.id]}
		ontransitionend={(e) => fold.finishFold(note.id, e)}
	>
		<div
			use:headingActions
			bind:this={fold.textEls[note.id]}
			class="note-markdown whitespace-normal text-[15px] leading-snug text-stone-800 dark:text-stone-200 {note.monospace ? 'font-mono' : ''} {fold.collapsed[
				note.id
			] && !fold.unclamped[note.id]
				? 'line-clamp-1'
				: ''}"
			use:highlightEvents
		>
			{@html html}
		</div>
	</div>
{:else}
	<div
		use:headingActions
		use:highlightEvents
		bind:this={fold.textEls[note.id]}
		class="note-markdown whitespace-normal text-[15px] leading-snug text-stone-800 dark:text-stone-200 {note.monospace ? 'font-mono' : ''}">{@html html}</div>
{/if}

{#if highlightAction}
	<div class="fixed z-[60] flex min-h-10 items-center rounded-full border border-stone-300 bg-white p-1 shadow-xl dark:border-stone-700 dark:bg-stone-900" style:top="{highlightAction.top}px" style:left="{highlightAction.left}px">
		<button type="button" class="rounded-full bg-amber-500 px-3 py-1.5 text-xs font-semibold text-stone-950" onmousedown={(event) => event.preventDefault()} onclick={() => highlightAction?.removeId ? void removeHighlight() : void saveHighlight()}>
			{highlightAction.removeId ? 'Remove highlight' : 'Highlight'}
		</button>
	</div>
{/if}

{#snippet headingItems(items: HeadingItem[])}
	<ul class="space-y-0.5">
		{#each items as heading (heading.id)}
			<li>
				{#if heading.children.length > 0}
					<div class="flex items-center gap-1">
						<a data-note-heading={heading.id} class="min-w-0 flex-1 rounded px-1 py-0.5 text-sm text-stone-600 hover:text-stone-950 hover:underline dark:text-stone-300 dark:hover:text-white" href="#{heading.id}">{heading.text}</a>
						<button
							type="button"
							class="grid h-7 w-7 shrink-0 place-items-center rounded text-stone-400 hover:bg-stone-100 dark:text-stone-500 dark:hover:bg-stone-800"
							aria-label="{collapsedHeadings[heading.id] ? 'Expand' : 'Collapse'} {heading.text}"
							aria-expanded={!collapsedHeadings[heading.id]}
							onclick={() => toggleHeading(heading.id)}
						><ChevronDown class="h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none {collapsedHeadings[heading.id] ? '-rotate-90' : ''}" /></button>
					</div>
					{#if !collapsedHeadings[heading.id]}
						<div class="ml-3 border-l border-stone-200 pl-2 dark:border-stone-700" transition:slide={{ duration: motionMs(180) }}>
							{@render headingItems(heading.children)}
						</div>
					{/if}
				{:else}
					<a data-note-heading={heading.id} class="block rounded px-1 py-0.5 text-sm text-stone-600 hover:text-stone-950 hover:underline dark:text-stone-300 dark:hover:text-white" href="#{heading.id}">{heading.text}</a>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<style>
	/* Preserve line breaks in paragraph text, not the formatting newlines
	   emitted between Markdown block and list elements. */
	:global(.note-markdown p) { white-space: pre-line; }
	:global(.note-markdown mark.note-highlight) {
		background: rgb(250 204 21 / 28%);
		border-bottom: 2px solid #d4a017;
		color: inherit;
		padding: 0 0.04em;
	}
	:global(.note-markdown > * + *) {
		margin-top: 0.65em;
	}
	/* A leading heading must not push its text below the one-line fold cap. */
	:global(.note-markdown > :first-child) {
		margin-top: 0;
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
		scroll-margin-top: 1rem;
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
