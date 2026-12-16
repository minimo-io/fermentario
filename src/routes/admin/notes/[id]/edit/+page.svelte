<script lang="ts">
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';
	import { getContext } from 'svelte';
	import NoteEditorPage from '$lib/components/NoteEditorPage.svelte';
	import DraftConflictDialog from '$lib/components/DraftConflictDialog.svelte';
	import { APP_KEY, type AppContext } from '$lib/app-context';
	import { datetimeLocalValue } from '$lib/datetime';
	import { noteEditorText } from '$lib/hashtags';
	import { youTubeWatchUrl } from '$lib/youtube';
	import { drafts } from '$lib/drafts.svelte';
	import { sameValues } from '$lib/draft-storage';
	import { showToast } from '$lib/toast.svelte';
	import type { Note, NoteKind } from '$lib/types';

	let { data } = $props();
	const app = getContext<AppContext>(APP_KEY);
	type Extra = { date: string; cover: string | null | undefined };

	// Saving keeps the editor open, so the route data stays at its first load.
	// The editor compares against this note instead; it updates after each save.
	// svelte-ignore state_referenced_locally
	let currentNote = $state<Note>(data.note);

	const NOTE_KINDS: NoteKind[] = ['note', 'writing', 'essay'];

	function noteBase(note: Note): Record<string, unknown> {
		return {
			title: note.title ?? '',
			content: noteEditorText(note.content, note.rawContent, note.tags ?? []),
			video: note.video ? youTubeWatchUrl(note.video) : '',
			icon: note.icon ?? '',
			kind: note.kind,
			date: datetimeLocalValue(note.created_at)
		};
	}

	function asText(values: Record<string, unknown>, key: string): string | null {
		return typeof values[key] === 'string' ? (values[key] as string) : null;
	}

	function asKind(values: Record<string, unknown>, key: string): NoteKind | null {
		const value = values[key];
		return NOTE_KINDS.includes(value as NoteKind) ? (value as NoteKind) : null;
	}

	function coverOf(values: Record<string, unknown>, fallback: string | null | undefined) {
		if (!('cover' in values)) return fallback;
		const cover = values.cover;
		if (cover === null) return null;
		return typeof cover === 'string' ? cover : fallback;
	}

	// Read the local draft before the first render. The admin shell has
	// already started the store with the active journal.
	// svelte-ignore state_referenced_locally
	const opened = browser ? drafts.open('note', data.note.id, noteBase(data.note)) : null;
	const savedValues = opened?.values ?? null;
	// svelte-ignore state_referenced_locally
	const restoredFor = savedValues ? data.note.id : '';

	// svelte-ignore state_referenced_locally
	let title = $state(asText(savedValues ?? {}, 'title') ?? data.note.title ?? '');
	// svelte-ignore state_referenced_locally
	let content = $state(
		asText(savedValues ?? {}, 'content') ?? noteEditorText(data.note.content, data.note.rawContent, data.note.tags ?? [])
	);
	// svelte-ignore state_referenced_locally
	let video = $state(
		asText(savedValues ?? {}, 'video') ?? (data.note.video ? youTubeWatchUrl(data.note.video) : '')
	);
	// svelte-ignore state_referenced_locally
	let icon = $state(asText(savedValues ?? {}, 'icon') ?? data.note.icon ?? '');
	// svelte-ignore state_referenced_locally
	let kind = $state<NoteKind>(asKind(savedValues ?? {}, 'kind') ?? data.note.kind ?? 'note');
	let extra = $state<Extra>({
		// svelte-ignore state_referenced_locally
		date: typeof savedValues?.date === 'string' ? savedValues.date : datetimeLocalValue(data.note.created_at),
		cover: coverOf(savedValues ?? {}, undefined)
	});
	let resetToken = $state(0);
	let touched = $state(false);
	let appliedFromServer = $state(false);
	let conflict = $derived(drafts.conflict('note', data.note.id));
	let savedChanged = $state(opened?.savedChanged ?? false);

	let appliedId = '';
	$effect(() => {
		const note = data.note as Note;
		if (appliedId === note.id) return;
		appliedId = note.id;
		// A restored draft keeps its values for its own note.
		if (restoredFor === note.id) return;
		title = note.title ?? '';
		content = noteEditorText(note.content, note.rawContent, note.tags ?? []);
		video = note.video ? youTubeWatchUrl(note.video) : '';
		icon = note.icon ?? '';
		kind = note.kind ?? 'note';
		extra = { date: datetimeLocalValue(note.created_at), cover: undefined };
	});

	// A draft from another device can arrive just after this page mounts.
	// Apply it only when the editor is still untouched.
	$effect(() => {
		if (!browser || savedValues || touched) return;
		const draft = drafts.get('note', data.note.id);
		if (!draft || appliedFromServer) return;
		appliedFromServer = true;
		applyValues(draft.values);
	});

	function applyValues(values: Record<string, unknown>) {
		const nextTitle = asText(values, 'title');
		const nextContent = asText(values, 'content');
		const nextVideo = asText(values, 'video');
		const nextIcon = asText(values, 'icon');
		const nextKind = asKind(values, 'kind');
		if (nextTitle !== null) title = nextTitle;
		if (nextContent !== null) content = nextContent;
		if (nextVideo !== null) video = nextVideo;
		if (nextIcon !== null) icon = nextIcon;
		if (nextKind !== null) kind = nextKind;
		extra = {
			date: typeof values.date === 'string' ? values.date : extra.date,
			cover: coverOf(values, extra.cover)
		};
		resetToken += 1;
	}

	function persist() {
		touched = true;
		const base = noteBase(currentNote);
		const values: Record<string, unknown> = { title, content, video, icon, kind, date: extra.date };
		if (extra.cover !== undefined) values.cover = extra.cover;
		if (extra.cover === undefined && sameValues(values, base)) {
			if (drafts.has('note', data.note.id)) drafts.clear('note', data.note.id);
			return;
		}
		drafts.write('note', data.note.id, base, values);
	}

	function onDraftExtra(next: { date: string; cover: string | null | undefined }) {
		extra = next;
		persist();
	}

	function useSaved() {
		void drafts.clear('note', currentNote.id);
		title = currentNote.title ?? '';
		content = noteEditorText(currentNote.content, currentNote.rawContent, currentNote.tags ?? []);
		video = currentNote.video ? youTubeWatchUrl(currentNote.video) : '';
		icon = currentNote.icon ?? '';
		kind = currentNote.kind ?? 'note';
		extra = { date: datetimeLocalValue(currentNote.created_at), cover: undefined };
		resetToken += 1;
		savedChanged = false;
	}

	function useOtherDraft() {
		const values = drafts.useRemote('note', data.note.id);
		if (values) applyValues(values);
	}

	function returnToNote() {
		void goto(`/admin/notes/${currentNote.id}`, { replaceState: true });
	}

	async function saveNote(
		nextContent: string,
		nextVideo: string,
		createdAt: number,
		cover: string | null | undefined,
		nextTitle: string,
		nextIcon: string,
		nextKind: NoteKind,
		audio: File | null | undefined
	) {
		const saved = await app.notes.onEditNote(currentNote.id, nextContent, nextVideo, createdAt, nextTitle, nextIcon, nextKind);
		let coverId = saved.coverId ?? null;
		if (cover !== undefined) {
			if (cover === null) {
				const response = await fetch(`/api/notes/${saved.id}/photo`, { method: 'DELETE' });
				if (!response.ok) throw new Error('Could not remove the cover image.');
				app.notes.onCoverNote(saved, null);
				coverId = null;
			} else {
				const response = await fetch(`/api/notes/${saved.id}/photo`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ photo: cover })
				});
				const photo = await response.json();
				if (!response.ok) throw new Error(photo?.error ?? 'Could not save the cover image.');
				app.notes.onCoverNote(saved, photo.id as string);
				coverId = photo.id as string;
			}
		}
		let audioId = saved.audioId ?? null;
		if (audio !== undefined) {
			if (audio === null) {
				const response = await fetch(`/api/notes/${saved.id}/audio`, { method: 'DELETE' });
				if (!response.ok) throw new Error('Could not remove the audio file.');
				app.notes.onAudioNote(saved, null);
				audioId = null;
			} else {
				const form = new FormData();
				form.set('audio', audio);
				const response = await fetch(`/api/notes/${saved.id}/audio`, {
					method: 'POST',
					body: form
				});
				const uploaded = await response.json();
				if (!response.ok) throw new Error(uploaded?.error ?? 'Could not save the audio file.');
				app.notes.onAudioNote(saved, uploaded.id as string);
				audioId = uploaded.id as string;
			}
		}
		// The saved note is now the source of truth; the draft is obsolete.
		drafts.clear('note', currentNote.id);
		savedChanged = false;
		currentNote = { ...saved, coverId, audioId };
		// Normalize the editor to what the server stored (trimmed title,
		// canonical YouTube URL, current date when the field was empty), so
		// the same values are not treated as pending changes.
		title = saved.title ?? '';
		content = noteEditorText(saved.content, saved.rawContent, saved.tags ?? []);
		video = saved.video ? youTubeWatchUrl(saved.video) : '';
		icon = saved.icon ?? '';
		kind = saved.kind ?? 'note';
		extra = { date: datetimeLocalValue(saved.created_at), cover: undefined };
		showToast('Note saved. Close it?', 'success', false, {
			duration: 5000,
			dismissLabel: 'Keep editing',
			action: {
				label: 'Close note',
				run: () => void goto(`/admin/notes/${saved.id}`, { replaceState: true })
			}
		});
		return currentNote;
	}
</script>

<svelte:head>
	<title>Edit {currentNote.title || 'note'} · fermentario</title>
</svelte:head>

{#key `${data.note.id}:${resetToken}`}
	<NoteEditorPage
		note={currentNote}
		{title}
		{content}
		{video}
		{icon}
		{kind}
		initialDate={extra.date}
		initialCover={extra.cover}
		coverId={currentNote.coverId ?? null}
		audioId={currentNote.audioId ?? null}
		onTitle={(value) => {
			title = value;
			persist();
		}}
		onContent={(value) => {
			content = value;
			persist();
		}}
		onVideo={(value) => {
			video = value;
			persist();
		}}
		onIcon={(value) => {
			icon = value;
			persist();
		}}
		onKind={(value) => {
			kind = value;
			persist();
		}}
		onDraft={onDraftExtra}
		onSave={saveNote}
		onCancel={returnToNote}
	/>
{/key}

{#if conflict}
	<DraftConflictDialog
		title="Draft from another device"
		message="Another device saved a newer draft for this note. Keep your version, or load the other draft?"
		keepLabel="Keep mine"
		otherLabel="Use other draft"
		topmost
		onKeep={() => drafts.keepLocal('note', data.note.id)}
		onOther={useOtherDraft}
	/>
{:else if savedChanged}
	<DraftConflictDialog
		title="The note changed elsewhere"
		message="The saved note changed after this draft began. Keep editing your draft, or start from the saved note?"
		keepLabel="Keep my draft"
		otherLabel="Use saved note"
		onKeep={() => (savedChanged = false)}
		onOther={useSaved}
	/>
{/if}
