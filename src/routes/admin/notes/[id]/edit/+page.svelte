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
	import type { Note } from '$lib/types';

	let { data } = $props();
	const app = getContext<AppContext>(APP_KEY);
	type Extra = { date: string; cover: string | null | undefined };

	function noteBase(note: Note): Record<string, unknown> {
		return {
			title: note.title ?? '',
			content: noteEditorText(note.content, note.rawContent, note.tags ?? []),
			video: note.video ? youTubeWatchUrl(note.video) : '',
			date: datetimeLocalValue(note.created_at)
		};
	}

	function asText(values: Record<string, unknown>, key: string): string | null {
		return typeof values[key] === 'string' ? (values[key] as string) : null;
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
		if (nextTitle !== null) title = nextTitle;
		if (nextContent !== null) content = nextContent;
		if (nextVideo !== null) video = nextVideo;
		extra = {
			date: typeof values.date === 'string' ? values.date : extra.date,
			cover: coverOf(values, extra.cover)
		};
		resetToken += 1;
	}

	function persist() {
		touched = true;
		const base = noteBase(data.note);
		const values: Record<string, unknown> = { title, content, video, date: extra.date };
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
		void drafts.clear('note', data.note.id);
		title = data.note.title ?? '';
		content = noteEditorText(data.note.content, data.note.rawContent, data.note.tags ?? []);
		video = data.note.video ? youTubeWatchUrl(data.note.video) : '';
		extra = { date: datetimeLocalValue(data.note.created_at), cover: undefined };
		resetToken += 1;
		savedChanged = false;
	}

	function useOtherDraft() {
		const values = drafts.useRemote('note', data.note.id);
		if (values) applyValues(values);
	}

	function returnToNote() {
		void goto(`/admin/notes/${data.note.id}`, { replaceState: true });
	}

	async function saveNote(
		nextContent: string,
		nextVideo: string,
		createdAt: number,
		cover: string | null | undefined,
		nextTitle: string
	) {
		const saved = await app.notes.onEditNote(data.note.id, nextContent, nextVideo, createdAt, nextTitle);
		if (cover !== undefined) {
			if (cover === null) {
				const response = await fetch(`/api/notes/${saved.id}/photo`, { method: 'DELETE' });
				if (!response.ok) throw new Error('Could not remove the cover image.');
				app.notes.onCoverNote(saved, null);
			} else {
				const response = await fetch(`/api/notes/${saved.id}/photo`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ photo: cover })
				});
				const data = await response.json();
				if (!response.ok) throw new Error(data?.error ?? 'Could not save the cover image.');
				app.notes.onCoverNote(saved, data.id as string);
			}
		}
		// The saved note is now the source of truth; the draft is obsolete.
		drafts.clear('note', data.note.id);
		await goto(`/admin/notes/${saved.id}`, { replaceState: true });
	}
</script>

<svelte:head>
	<title>Edit {data.note.title || 'note'} · fermentario</title>
</svelte:head>

{#key `${data.note.id}:${resetToken}`}
	<NoteEditorPage
		note={data.note}
		{title}
		{content}
		{video}
		initialDate={extra.date}
		initialCover={extra.cover}
		coverId={data.note.coverId ?? null}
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
