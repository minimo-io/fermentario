<script lang="ts">
	import { getContext, onDestroy, onMount } from 'svelte';
	import { APP_KEY, type AppContext } from '$lib/app-context';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import Flag from '@lucide/svelte/icons/flag';
	import Star from '@lucide/svelte/icons/star';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Minimize from '@lucide/svelte/icons/minimize';
	import NoteBody from '$lib/components/NoteBody.svelte';
	import CommentModal from '$lib/components/CommentModal.svelte';
	import CommentItem from '$lib/components/CommentItem.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import EntityTitle from '$lib/components/EntityTitle.svelte';
	import NoteActionsMenu from '$lib/components/NoteActionsMenu.svelte';
	import DraftPill from '$lib/components/DraftPill.svelte';
	import Kbd from '$lib/components/Kbd.svelte';
	import { NOTE_PAGE_KEYS } from '$lib/shortcuts';
	import { drafts } from '$lib/drafts.svelte';
	import { contentWidthClass } from '$lib/display';
	import { sortComments } from '$lib/comments';
	import { loading } from '$lib/loading.svelte';
	import { showToast } from '$lib/toast.svelte';
	import { preferredSpeechVoiceURI, speakText, speechStartedMessage, type SpeechLang } from '$lib/speech';
	import { connectivity } from '$lib/connectivity.svelte';
	import { offlineNotes } from '$lib/offline-notes.svelte';
	import type { Note, NoteComment } from '$lib/types';

	let { data } = $props();
	const app = getContext<AppContext>(APP_KEY);
	const readOnly = $derived(data.offlineCopy || (connectivity.initialized && !connectivity.online));
	// svelte-ignore state_referenced_locally
	let note = $state<Note>(data.note);
	// svelte-ignore state_referenced_locally
	let comments = $state<NoteComment[]>(data.comments);
	let lang = $state('en');
	let contentClass = $state('max-w-2xl');
	let confirming = $state(false);
	let menuOpen = $state(false);
	let reading = $state(false);
	let fullscreen = $state(false);
	let stopSpeech: (() => void) | null = null;
	let speechGeneration = 0;
	onDestroy(() => {
		speechGeneration += 1;
		stopSpeech?.();
		if (typeof document !== 'undefined' && document.fullscreenElement) {
			void document.exitFullscreen().catch(() => {});
		}
	});
	let addingComment = $state(false);
	let editingComment = $state<NoteComment | null>(null);
	let confirmingComment = $state<NoteComment | null>(null);

	$effect(() => {
		if (!readOnly) return;
		menuOpen = false;
		addingComment = false;
		editingComment = null;
		confirmingComment = null;
		confirming = false;
	});

	$effect(() => {
		note = data.note;
		comments = data.comments;
	});

	onMount(() => {
		document.addEventListener('fullscreenchange', syncFullscreen);
		try {
			const raw = localStorage.getItem('fermentario.config');
			if (raw) {
				const c = JSON.parse(raw) as { entriesLang?: string; contentWidth?: string };
				if (c?.entriesLang) lang = c.entriesLang;
				contentClass = contentWidthClass(c?.contentWidth);
			}
		} catch {}
		return () => document.removeEventListener('fullscreenchange', syncFullscreen);
	});

	function syncFullscreen() {
		fullscreen = document.fullscreenElement === document.documentElement;
	}

	async function exitFullscreen() {
		if (document.fullscreenElement) {
			try { await document.exitFullscreen(); } catch {}
		}
		fullscreen = false;
	}

	async function toggleFullscreen() {
		if (fullscreen) {
			await exitFullscreen();
			return;
		}
		fullscreen = true;
		if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen) return;
		try {
			await document.documentElement.requestFullscreen();
		} catch {
			// Keep the clear in-app distraction-free mode when native fullscreen is blocked.
		}
	}

	async function refresh() {
		const res = await loading.track(fetch(`/api/notes/${note.id}`));
		if (res.ok) note = ((await res.json()).note as Note) ?? note;
		const cres = await loading.track(fetch(`/api/notes/${note.id}/comments`));
		if (cres.ok) {
			const d = (await cres.json()) as { comments?: NoteComment[] };
			comments = d.comments ?? [];
		}
		await loading.track(invalidateAll());
	}

	async function addComment(text: string): Promise<boolean> {
		if (readOnly) return false;
		try {
			const res = await loading.track(fetch(`/api/notes/${note.id}/comments`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ content: text })
			}));
			const d = await res.json();
			if (!res.ok) return false;
			comments = sortComments([d.comment as NoteComment, ...comments]);
			app.notes.onCommentAdded(note, d.comment);
			return true;
		} catch {
			return false;
		}
	}

	async function updateComment(c: NoteComment, text: string): Promise<boolean> {
		if (readOnly) return false;
		try {
			const res = await loading.track(fetch(`/api/notes/${note.id}/comments/${c.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ content: text })
			}));
			const d = await res.json();
			if (!res.ok) return false;
			comments = sortComments(comments.map((x) => (x.id === c.id ? (d.comment as NoteComment) : x)));
			app.notes.onCommentEdited(d.comment);
			return true;
		} catch {
			return false;
		}
	}

	async function togglePin(c: NoteComment) {
		if (readOnly) return;
		try {
			const res = await loading.track(fetch(`/api/notes/${note.id}/comments/${c.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ pinned: !c.pinned })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to update comment.');
			const saved = d.comment as NoteComment;
			comments = sortComments(comments.map((x) => (x.id === c.id ? saved : x)));
			void offlineNotes.editComment(note.id, saved);
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to update comment.');
		}
	}

	async function deleteComment(c: { id: string }) {
		if (readOnly) return;
		const res = await loading.track(fetch(`/api/notes/${note.id}/comments/${c.id}`, { method: 'DELETE' }));
		if (!res.ok) {
			showToast('Failed to delete comment.');
			return;
		}
		comments = comments.filter((x) => x.id !== c.id);
		app.notes.onCommentDeleted(note.id, c.id);
		await refresh();
	}

	async function toggleMonospace(n: Note) {
		const res = await loading.track(fetch(`/api/notes/${n.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ monospace: !n.monospace })
		}));
		const d = await res.json();
		if (!res.ok) throw new Error(d?.error ?? 'Could not save note settings.');
		note = d.note as Note;
		void offlineNotes.saveCopy(note, comments);
	}

	async function remove() {
		const res = await loading.track(fetch(`/api/notes/${note.id}`, { method: 'DELETE' }));
		if (!res.ok) {
			showToast('Failed to delete note.');
			return;
		}
		void offlineNotes.removeNote(note.id);
		await app.notes.refreshTimeline();
		await goto('/admin/notes', { invalidateAll: true });
	}

	async function removeTag(tag: string) {
		const res = await loading.track(fetch(`/api/notes/${note.id}/tags/${encodeURIComponent(tag)}`, { method: 'DELETE' }));
		if (!res.ok) {
			showToast('Failed to remove the tag.');
			return;
		}
		await refresh();
	}

	async function toggleFeature() {
		menuOpen = false;
		const res = await loading.track(fetch(`/api/notes/${note.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ featured: !note.featured })
		}));
		if (!res.ok) {
			showToast('Failed to update note.');
			return;
		}
		await refresh();
		void offlineNotes.refreshPack();
	}

	async function togglePublish() {
		menuOpen = false;
		const res = await loading.track(fetch(`/api/notes/${note.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ published: !note.published })
		}));
		if (!res.ok) {
			showToast('Failed to update note.');
			return;
		}
		showToast(!note.published ? 'Note published.' : 'Note unpublished.', 'success');
		await refresh();
	}

	async function toggleImportantAction(n: Note) {
		note = await app.notes.onImportantNote(n);
	}

	async function toggleComments() {
		menuOpen = false;
		const res = await loading.track(fetch(`/api/notes/${note.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ commentsEnabled: !(note.commentsEnabled ?? true) })
		}));
		if (!res.ok) {
			showToast('Failed to update note.');
			return;
		}
		await refresh();
	}

	async function copy() {
		menuOpen = false;
		try {
			if (!navigator.clipboard) throw new Error('clipboard unavailable');
			await navigator.clipboard.writeText(note.content);
		} catch {
			showToast('Could not copy — clipboard unavailable.');
		}
	}

	function read() {
		menuOpen = false;
		speechGeneration += 1;
		const generation = speechGeneration;
		if (reading) {
			stopSpeech?.();
			stopSpeech = null;
			reading = false;
			return;
		}
		const speechLang: SpeechLang = lang === 'es' || lang === 'pt' ? lang : 'en';
		const result = speakText(note.content, speechLang, preferredSpeechVoiceURI(), () => {
			if (speechGeneration === generation) showToast(speechStartedMessage(speechLang), 'success');
		}, () => {
			if (speechGeneration !== generation) return;
			reading = false;
			stopSpeech = null;
		}, (message) => {
			if (speechGeneration !== generation) return;
			reading = false;
			stopSpeech = null;
			showToast(message);
		});
		if (typeof result === 'string') {
			showToast(result);
			return;
		}
		stopSpeech = result;
		reading = true;
	}

	function openEdit() {
		if (readOnly) return;
		menuOpen = false;
		void goto(`/admin/notes/${note.id}/edit`);
	}

	function backToNotes() {
		void goto('/admin/notes');
	}

	/** `E` opens the editor on the note page. Ignore modifiers, text fields
	 *  and any open dialog so it never steals a keystroke from a form. */
	function onKeydown(event: KeyboardEvent) {
		if (event.isComposing || event.repeat) return;
		if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
		const target = event.target as HTMLElement | null;
		if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
		if (document.querySelector('[role="dialog"]')) return;
		if (event.key.toLowerCase() === NOTE_PAGE_KEYS.back) {
			event.preventDefault();
			event.stopPropagation();
			backToNotes();
			return;
		}
		if (event.key.toLowerCase() === 'f') {
			event.preventDefault();
			void toggleFullscreen();
			return;
		}
		if (event.key === 'Escape' && fullscreen && !document.fullscreenElement) {
			event.preventDefault();
			fullscreen = false;
			return;
		}
		if (event.key.toLowerCase() !== 'e' || fullscreen || readOnly) return;
		event.preventDefault();
		openEdit();
	}
</script>

<svelte:head>
	<title>{note.title || note.content.slice(0, 40)} · fermentario</title>
</svelte:head>

<svelte:window onkeydown={onKeydown} />

<main class="{fullscreen ? 'fixed inset-0 z-[100] min-h-dvh overflow-y-auto bg-white dark:bg-stone-950' : 'min-h-dvh'}">
	{#if fullscreen}
		<button data-fixed-top-obstacle type="button" class="fixed right-4 top-4 z-[101] inline-flex min-h-11 items-center gap-2 rounded-full border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 shadow-lg dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100" onclick={() => void exitFullscreen()} aria-label="Exit fullscreen mode (Escape)">
			<Minimize class="h-4 w-4" /> Exit fullscreen <kbd class="rounded bg-stone-100 px-1.5 py-0.5 text-xs dark:bg-stone-800">Esc</kbd>
		</button>
	{/if}
	<div class="mx-auto {contentClass} px-6 {fullscreen ? 'pt-20 pb-12' : 'pt-[max(1rem,env(safe-area-inset-top))] pb-24'}">
		{#if readOnly}
			<p class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100" role="status">
				Offline copy · saved {data.offlineSavedAt ? new Date(data.offlineSavedAt).toLocaleString() : 'before the connection was lost'}. Read-only.
			</p>
		{/if}
		{#if !fullscreen}<header class="mb-5">
			<a href="/admin/notes" aria-keyshortcuts={NOTE_PAGE_KEYS.back.toUpperCase()} class="inline-flex items-center gap-1 text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200">
				<ArrowLeft class="h-3.5 w-3.5" /> All notes<Kbd keys={[NOTE_PAGE_KEYS.back.toUpperCase()]} />
			</a>
			<EntityTitle label="Note" id={note.id} />
			<p class="mt-1 flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-stone-400 dark:text-stone-500">
				<span>
					{new Date(note.created_at).toLocaleString(lang === 'es' ? 'es-ES' : lang === 'pt' ? 'pt-PT' : 'en-US', {
						weekday: 'long',
						day: 'numeric',
						month: 'long',
						year: 'numeric',
						hour: '2-digit',
						minute: '2-digit'
					})}
					{#if note.updated_at > note.created_at}· edited{/if}
				</span>
				{#if note.published}
					<span class="rounded-full bg-emerald-100 dark:bg-emerald-900/50 px-1.5 py-px text-[10px] font-medium text-emerald-700 dark:text-emerald-300">Published</span>
				{:else if readOnly}
					<span class="rounded-full border border-stone-200 dark:border-stone-800 px-1.5 py-px text-[10px] font-medium text-stone-400 dark:text-stone-500">Unpublished</span>
				{:else}
					<button
						type="button"
						class="rounded-full border border-stone-200 dark:border-stone-800 px-2 py-px text-[10px] font-medium text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
						onclick={() => void togglePublish()}
					>Publish</button>
				{/if}
				{#if note.important}
					<span class="inline-flex items-center gap-1 rounded-full bg-red-100 dark:bg-red-900/50 px-1.5 py-px text-[10px] font-medium text-red-700 dark:text-red-300"><Flag class="h-3 w-3" />Important</span>
				{/if}
				{#if drafts.has('note', note.id)}<DraftPill syncing={drafts.syncing('note', note.id)} />{/if}
			</p>
		</header>{/if}

		<article class="relative rounded-2xl border px-4 py-3 {note.important ? 'border-red-400 bg-red-50/70 dark:border-red-500 dark:bg-red-950/25' : note.featured ? 'border-amber-400 bg-white/70 dark:bg-stone-900/70' : 'border-stone-200/80 bg-white/70 dark:border-stone-800/80 dark:bg-stone-900/70'}">
			<div class="flex items-start gap-2">
				{#if note.featured}<Star class="mt-1 h-4 w-4 shrink-0 fill-amber-400 text-amber-400" aria-label="Featured" />{/if}
				{#if note.important}<Flag class="mt-1 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-label="Important" />{/if}
				<div class="min-w-0 flex-1">
					<NoteBody
						{note}
						variant="page"
						showCover={!readOnly}
						showAudio={!readOnly}
						enableHighlights={!readOnly}
						removableTags={!readOnly}
						onRemoveTag={removeTag}
						{lang}
					/>
				</div>
				{#if !fullscreen && !readOnly}<button
						type="button"
						class="max-sm:absolute max-sm:top-1 max-sm:right-2 max-sm:bg-white/90 dark:max-sm:bg-stone-900/90 grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-300 dark:text-stone-600 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-600 dark:hover:text-stone-300"
						aria-label="Note actions"
						onclick={() => (menuOpen = true)}
					>
						<EllipsisVertical class="h-5 w-5" />
					</button>{/if}
			</div>
		</article>

		{#if !fullscreen}<section class="mt-6" aria-label="Comments on this note">
			<div class="mb-1 flex items-center justify-between gap-2">
				<h2 class="text-xs font-medium uppercase tracking-widest text-stone-400 dark:text-stone-500">Comments</h2>
				{#if note.commentsEnabled === false}
					<span class="rounded-full border border-stone-300 dark:border-stone-700 px-3 py-1 text-xs font-medium text-stone-400 dark:text-stone-500" title="New comments are disabled for this note">Comments closed</span>
				{:else if readOnly}
					<span class="rounded-full border border-stone-300 dark:border-stone-700 px-3 py-1 text-xs font-medium text-stone-400 dark:text-stone-500">Read-only offline copy</span>
				{:else}
					<button
						type="button"
						class="inline-flex items-center gap-1 rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
						aria-haspopup="dialog"
						onclick={() => (addingComment = true)}
					><MessageCircle class="h-3.5 w-3.5" /> Add comment</button>
				{/if}
			</div>
			{#if comments.length === 0}
				<p class="rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 px-4 py-6 text-center text-sm text-stone-500 dark:text-stone-400">
					{note.commentsEnabled === false ? 'Comments are closed on this note.' : 'No comments yet — narrate how this note evolves.'}
				</p>
			{:else}
				<ul class="space-y-2">
					{#each comments as c (c.id)}
						<CommentItem
							id={c.id}
							targeted={page.url.searchParams.get('comment') === c.id}
							content={c.content}
							date={new Date(c.created_at).toLocaleDateString(lang === 'es' ? 'es-ES' : lang === 'pt' ? 'pt-PT' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
							pinned={c.pinned}
							onPin={readOnly ? undefined : () => void togglePin(c)}
							onEdit={readOnly ? undefined : () => (editingComment = c)}
							onDelete={readOnly ? undefined : () => (confirmingComment = c)}
						/>
					{/each}
				</ul>
			{/if}
		</section>{/if}
	</div>
</main>

{#if addingComment && !readOnly}
	<CommentModal
		onSubmit={addComment}
		onClose={() => (addingComment = false)}
	/>
{/if}

{#if editingComment && !readOnly}
	{@const c = editingComment}
	<CommentModal
		title="Edit comment"
		placeholder="Edit comment…"
		submitLabel="Save"
		successMessage="Comment updated."
		initial={c.content}
		onSubmit={(text) => updateComment(c, text)}
		onClose={() => (editingComment = null)}
	/>
{/if}

{#if confirmingComment && !readOnly}
	<ConfirmDialog
		title="Delete this comment?"
		message="The comment is removed from this note only. Everything else stays."
		confirmLabel="Delete comment"
		cancelLabel="Cancel"
		confirmTone="danger"
		onConfirm={() => { const c = confirmingComment; confirmingComment = null; if (c) void deleteComment(c); }}
		onCancel={() => (confirmingComment = null)}
	/>
{/if}

{#if menuOpen && !readOnly}
	<NoteActionsMenu
		{note}
		onListen={read}
		onEdit={openEdit}
		onDelete={() => { menuOpen = false; confirming = true; }}
		onFeature={toggleFeature}
		onImportant={toggleImportantAction}
		onPublish={togglePublish}
		onToggleComments={toggleComments}
		onToggleMonospace={toggleMonospace}
		onClose={() => (menuOpen = false)}
	/>
{/if}

{#if confirming && !readOnly}
	<ConfirmDialog
		title="Delete this note?"
		message="This will permanently remove the entry. You cannot undo this."
		confirmLabel="Delete"
		cancelLabel="Cancel"
		confirmTone="danger"
		onConfirm={() => void remove()}
		onCancel={() => (confirming = false)}
	/>
{/if}
