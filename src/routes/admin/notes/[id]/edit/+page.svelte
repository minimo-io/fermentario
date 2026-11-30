<script lang="ts">
	import { goto } from '$app/navigation';
	import { getContext } from 'svelte';
	import NoteEditorPage from '$lib/components/NoteEditorPage.svelte';
	import { APP_KEY, type AppContext } from '$lib/app-context';
	import { withTrailingHashtags } from '$lib/hashtags';
	import { youTubeWatchUrl } from '$lib/youtube';
	import type { Note } from '$lib/types';

	let { data } = $props();
	const app = getContext<AppContext>(APP_KEY);
	// Route data also resets the fields when SvelteKit reuses this page for a
	// different note id. The initial value keeps server rendering complete.
	// svelte-ignore state_referenced_locally
	let title = $state(data.note.title ?? '');
	// svelte-ignore state_referenced_locally
	let content = $state(withTrailingHashtags(data.note.content, data.note.tags));
	// svelte-ignore state_referenced_locally
	let video = $state(data.note.video ? youTubeWatchUrl(data.note.video) : '');

	$effect(() => {
		const note = data.note as Note;
		title = note.title ?? '';
		content = withTrailingHashtags(note.content, note.tags);
		video = note.video ? youTubeWatchUrl(note.video) : '';
	});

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
		await goto(`/admin/notes/${saved.id}`, { replaceState: true });
	}
</script>

<svelte:head>
	<title>Edit {data.note.title || 'note'} · fermentario</title>
</svelte:head>

{#key data.note.id}
	<NoteEditorPage
		note={data.note}
		{title}
		{content}
		{video}
		coverId={data.note.coverId ?? null}
		onTitle={(value) => (title = value)}
		onContent={(value) => (content = value)}
		onVideo={(value) => (video = value)}
		onSave={saveNote}
		onCancel={returnToNote}
	/>
{/key}
