<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { fade, slide } from 'svelte/transition';
	import { BACKDROP_MS, motionMs } from '$lib/motion';
	import { datetimeLocalTimestamp, datetimeLocalValue } from '$lib/datetime';
	import { noteEditorText, splitHashtags } from '$lib/hashtags';
	import { extractYouTubeId, youTubeWatchUrl } from '$lib/youtube';
	import { fileToPhotoUrl } from '$lib/stock-photo';
	import { AUDIO_ACCEPT, formatAudioSize, validateClientAudioFile } from '$lib/note-audio';
	import NoteFinder from '$lib/components/NoteFinder.svelte';
	import TagFinder from '$lib/components/TagFinder.svelte';
	import NoteBody from '$lib/components/NoteBody.svelte';
	import NoteAudio from '$lib/components/NoteAudio.svelte';
	import EmojiPicker from '$lib/components/EmojiPicker.svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import FileAudio from '@lucide/svelte/icons/file-audio';
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import SmilePlus from '@lucide/svelte/icons/smile-plus';
	import X from '@lucide/svelte/icons/x';
	import type { Note, NoteKind } from '$lib/types';

	type Props = {
		note: Note;
		title: string;
		content: string;
		video: string;
		icon: string;
		kind: NoteKind;
		coverId: string | null;
		audioId: string | null;
		/** Restored draft values, when the page reopened a saved draft. */
		initialDate?: string;
		initialCover?: string | null | undefined;
		onTitle: (value: string) => void;
		onContent: (value: string) => void;
		onVideo: (value: string) => void;
		onIcon: (value: string) => void;
		onKind: (value: NoteKind) => void;
		/** Date and cover changes, so the route can keep the draft current. */
		onDraft?: (fields: { date: string; cover: string | null | undefined }) => void;
		onSave: (content: string, video: string, createdAt: number, cover: string | null | undefined, title: string, icon: string, kind: NoteKind, audio: File | null | undefined) => Promise<Note>;
		onCancel: () => void;
	};
	let {
		note,
		title,
		content,
		video,
		icon,
		kind,
		coverId,
		audioId,
		initialDate,
		initialCover,
		onTitle,
		onContent,
		onVideo,
		onIcon,
		onKind,
		onDraft,
		onSave,
		onCancel
	}: Props = $props();

	let saving = $state(false);
	let error = $state('');
	let textarea = $state<HTMLTextAreaElement | null>(null);
	let mobile = $state(true);
	let previewOpen = $state(false);
	let mobilePreviewOpen = $state(false);
	// svelte-ignore state_referenced_locally
	let detailsOpen = $state(
		Boolean(title.trim() || video.trim() || icon || kind !== 'note' || coverId || initialCover || audioId)
	);
	let iconPickerOpen = $state(false);
	// svelte-ignore state_referenced_locally
	let dateValue = $state(initialDate ?? datetimeLocalValue(note.created_at));
	let maxDate = $state(datetimeLocalValue(Date.now()));
	// svelte-ignore state_referenced_locally
	// svelte-ignore state_referenced_locally
	let coverPreview = $state<string | null>(
		initialCover === undefined ? (coverId ? `/api/notes/photos/${coverId}` : null) : initialCover
	);
	// svelte-ignore state_referenced_locally
	let coverData = $state<string | null | undefined>(initialCover);
	let audioChoice = $state<File | null | undefined>(undefined);
	let audioObjectUrl = $state<string | null>(null);
	$effect(() => {
		if (!(audioChoice instanceof File)) {
			audioObjectUrl = null;
			return;
		}
		const url = URL.createObjectURL(audioChoice);
		audioObjectUrl = url;
		return () => URL.revokeObjectURL(url);
	});
	const audioPreviewUrl = $derived(
		audioChoice === null
			? null
			: audioChoice instanceof File
				? audioObjectUrl
				: audioId
					? `/api/notes/audio/${encodeURIComponent(audioId)}`
					: null
	);
	const pendingTags = $derived(splitHashtags(content).tags);
	const empty = $derived(splitHashtags(content).content.trim().length === 0);
	const originalDate = $derived(datetimeLocalValue(note.created_at));
	const unchanged = $derived(
		title.trim() === (note.title ?? '').trim() &&
		content.trim() === noteEditorText(note.content, note.rawContent, note.tags).trim() &&
		video.trim() === (note.video ? youTubeWatchUrl(note.video) : '') &&
		icon === (note.icon ?? '') &&
		kind === note.kind &&
		dateValue === originalDate &&
		coverData === undefined &&
		audioChoice === undefined
	);

	onMount(() => {
		try {
			const config = JSON.parse(localStorage.getItem('fermentario.config') ?? '{}');
			previewOpen = config.notePreview === true;
		} catch {}
		const query = window.matchMedia('(min-width: 640px)');
		const update = () => (mobile = !query.matches);
		update();
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});

	$effect(() => {
		maxDate = datetimeLocalValue(Date.now());
		void tick().then(() => {
			textarea?.focus();
			textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
		});
	});

	async function pickCover(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		try {
			coverData = await fileToPhotoUrl(file);
			coverPreview = coverData;
			error = '';
			notifyDraft();
		} catch {
			error = 'Could not read the image.';
		}
	}

	function notifyDraft() {
		onDraft?.({ date: dateValue, cover: coverData });
	}

	function toggleDetails() {
		detailsOpen = !detailsOpen;
		if (!mobile) return;
		if (detailsOpen) {
			textarea?.blur();
		} else {
			void tick().then(() => textarea?.focus());
		}
	}

	function removeCover() {
		coverData = null;
		coverPreview = null;
		notifyDraft();
	}

	function pickAudio(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		const problem = validateClientAudioFile(file);
		if (problem) {
			error = problem;
			return;
		}
		audioChoice = file;
		error = '';
	}

	function removeAudio() {
		audioChoice = null;
	}

	async function save() {
		if (saving || empty || unchanged) return;
		saving = true;
		error = '';
		try {
			const createdAt = dateValue === originalDate
				? note.created_at
				: Math.min(datetimeLocalTimestamp(dateValue) ?? Date.now(), Date.now());
			const saved = await onSave(content.trim(), video.trim(), createdAt, coverData, title.trim(), icon, kind, audioChoice);
			// The editor stays open: the saved note is the new baseline, so the
			// stored cover, audio and canonical date are no longer pending changes.
			coverData = undefined;
			audioChoice = undefined;
			dateValue = datetimeLocalValue(saved.created_at);
		} catch (cause) {
			error = (cause as Error)?.message ?? 'Could not save the note.';
		} finally {
			saving = false;
		}
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.isComposing) return;
		if (mobilePreviewOpen) {
			if (event.key === 'Escape') {
				event.preventDefault();
				mobilePreviewOpen = false;
			}
			return;
		}
		if (iconPickerOpen && event.key === 'Escape') {
			event.preventDefault();
			iconPickerOpen = false;
			return;
		}
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			void save();
		} else if (event.key === 'Escape' && !saving) {
			onCancel();
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div
	class="fixed inset-0 z-50 flex h-dvh min-h-0 flex-col bg-white dark:bg-stone-900"
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<div class="mx-auto flex w-full max-w-2xl items-center justify-between gap-2 px-6 pt-6">
		<button
			type="button"
			class="inline-flex min-h-10 items-center gap-2 rounded-full border border-stone-300 px-4 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
			onclick={onCancel}
			disabled={saving}
		><X class="h-3.5 w-3.5" /> Back to note</button>
		<div class="flex items-center gap-2">
			<button type="button" aria-pressed={mobile ? undefined : previewOpen} aria-haspopup={mobile ? 'dialog' : undefined} onclick={() => { if (mobile) mobilePreviewOpen = true; else previewOpen = !previewOpen; }}
				class="min-h-10 rounded-full border border-stone-300 px-4 py-1.5 text-xs font-medium text-stone-600 dark:border-stone-700 dark:text-stone-300">
				{mobile ? 'Preview' : previewOpen ? 'Hide preview' : 'Show preview'}
			</button>
		<button
			type="button"
			class="min-h-10 rounded-full bg-stone-900 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-stone-700"
			onclick={() => void save()}
			disabled={saving || empty || unchanged}
		>{saving ? 'Saving…' : 'Save'}</button>
		</div>
	</div>

	<button
		type="button"
		class="mx-auto mt-3 flex min-h-10 w-full max-w-2xl items-center justify-between px-6 text-xs font-medium text-stone-500 dark:text-stone-400"
		aria-expanded={detailsOpen}
		onclick={toggleDetails}
	>
		<span>{detailsOpen ? 'Hide details' : 'Icon, title, type, date, video, cover and audio'}</span>
		<ChevronDown class="h-4 w-4 transition-transform duration-200 motion-reduce:transition-none {detailsOpen ? 'rotate-180' : ''}" />
	</button>

	{#if detailsOpen}
		<div class="min-h-0 shrink-0 overflow-y-auto" transition:slide={{ duration: motionMs(180) }}>
			<div class="mx-auto flex w-full max-w-2xl flex-wrap items-center gap-2 px-6">
		<button
			type="button"
			class="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-stone-200 bg-stone-50 text-xl leading-none text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-800/50 dark:text-stone-300 dark:hover:bg-stone-800"
			aria-label={icon ? 'Change note icon' : 'Add note icon'}
			aria-expanded={iconPickerOpen}
			title={icon ? 'Change note icon' : 'Add note icon'}
			onclick={() => (iconPickerOpen = !iconPickerOpen)}
		>
			{#if icon}{icon}{:else}<SmilePlus class="h-4 w-4" />{/if}
		</button>
		<input
			class="min-w-0 flex-1 basis-48 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-base text-stone-800 outline-none focus:border-stone-400 dark:border-stone-800 dark:bg-stone-800/50 dark:text-stone-200 dark:focus:border-stone-600"
			aria-label="Note title"
			placeholder="Title (optional)"
			value={title}
			oninput={(event) => onTitle(event.currentTarget.value)}
			maxlength={120}
		/>
		<label class="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] text-stone-500 dark:border-stone-800 dark:bg-stone-800/50 dark:text-stone-400">
			<span class="shrink-0">Type</span>
			<select
				aria-label="Note type"
				value={kind}
				onchange={(event) => onKind(event.currentTarget.value as NoteKind)}
				class="bg-transparent text-stone-600 outline-none dark:text-stone-300"
			>
				<option value="note">Normal note</option>
				<option value="writing">Writing idea</option>
				<option value="essay">Essay</option>
			</select>
		</label>
		<label class="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] text-stone-500 dark:border-stone-800 dark:bg-stone-800/50 dark:text-stone-400">
			<CalendarClock class="h-3.5 w-3.5 shrink-0" />
			<span class="shrink-0">Date</span>
			<input
				type="datetime-local"
				value={dateValue}
				max={maxDate}
				aria-label="Note date and time"
				title="Leave empty to use the current time"
				class="min-w-0 max-w-[11rem] bg-transparent text-base text-stone-600 outline-none dark:text-stone-300"
				oninput={(event) => {
					dateValue = event.currentTarget.value;
					notifyDraft();
				}}
			/>
		</label>
			</div>

			{#if iconPickerOpen}
				<div class="mx-auto mt-2 w-full max-w-2xl px-6">
					<EmojiPicker value={icon} onPick={onIcon} onClose={() => (iconPickerOpen = false)} />
				</div>
			{/if}

			<div class="mx-auto mt-2 flex w-full max-w-2xl flex-wrap items-center gap-2 px-6">
		<input
			class="min-w-0 flex-1 basis-48 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-base text-stone-700 outline-none placeholder:text-stone-400 focus:border-stone-400 dark:border-stone-800 dark:bg-stone-800/50 dark:text-stone-300 dark:focus:border-stone-600"
			aria-label="YouTube URL"
			placeholder="YouTube URL (optional)"
			value={video}
			oninput={(event) => onVideo(event.currentTarget.value)}
			inputmode="url"
		/>
		{#if coverPreview}
			<div class="flex items-center gap-2">
				<img src={coverPreview} alt="Note cover preview" class="h-10 w-16 rounded-lg object-cover" />
				<button
					type="button"
					class="grid h-9 w-9 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-rose-600 dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-rose-400"
					aria-label="Remove cover image"
					onclick={removeCover}
				><X class="h-4 w-4" /></button>
			</div>
		{:else}
			<label class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800">
				<ImagePlus class="h-3.5 w-3.5" /> Cover
				<input type="file" accept="image/*" class="sr-only" onchange={pickCover} />
			</label>
		{/if}
		{#if audioPreviewUrl}
			<div class="flex min-w-0 items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-stone-700 dark:border-stone-800 dark:bg-stone-800/50 dark:text-stone-200">
				<FileAudio class="h-3.5 w-3.5 shrink-0" />
				{#if audioChoice instanceof File}
					<span class="max-w-[10rem] truncate">{audioChoice.name}</span>
					<span class="shrink-0 text-[11px] tabular-nums text-stone-400">{formatAudioSize(audioChoice.size)}</span>
				{:else}
					<span>Audio attached</span>
				{/if}
				<button
					type="button"
					class="grid h-6 w-6 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-200/70 hover:text-rose-600 dark:text-stone-500 dark:hover:bg-stone-700 dark:hover:text-rose-400"
					aria-label="Remove audio"
					onclick={removeAudio}
				><X class="h-3.5 w-3.5" /></button>
			</div>
		{:else}
			<label class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800">
				<FileAudio class="h-3.5 w-3.5" /> Audio
				<input type="file" accept={AUDIO_ACCEPT} class="sr-only" onchange={pickAudio} />
			</label>
		{/if}
			</div>

			{#if pendingTags.length > 0}
				<div class="mx-auto mt-2 flex w-full max-w-2xl flex-wrap items-center gap-1 px-6">
					{#each pendingTags as tag (tag)}
						<span class="rounded-full border border-dashed border-stone-300 bg-white px-2 py-0.5 text-[11px] text-stone-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400">#{tag}</span>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
	{#if error}
		<p class="mx-auto mt-2 w-full max-w-2xl px-6 text-xs text-rose-500 dark:text-rose-400" role="alert">{error}</p>
	{/if}
	<div class="mx-auto flex min-h-0 w-full flex-1 gap-6 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 {!mobile && previewOpen ? 'max-w-6xl' : 'max-w-2xl'}">
		<div class="relative flex min-h-0 min-w-0 flex-1">
		<textarea
			bind:this={textarea}
			class="h-full w-full resize-none bg-transparent text-base leading-relaxed text-stone-800 outline-none dark:text-stone-200 {note.monospace ? 'font-mono' : ''}"
			value={content}
			oninput={(event) => onContent(event.currentTarget.value)}
			placeholder="Write a note. Use #tags and [[note links]]."
			aria-label="Note text"
		></textarea>
		<NoteFinder {textarea} excludeId={note.id} />
		<TagFinder {textarea} />
		</div>
		{#if !mobile && previewOpen}
			<section aria-label="Note preview" class="min-w-0 flex-1 overflow-y-auto rounded-2xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-800 dark:bg-stone-950">
				<h2 class="mb-3 text-xs font-medium text-stone-500 dark:text-stone-400">Preview</h2>
				{@render previewContent()}
			</section>
		{/if}
	</div>
</div>

{#snippet previewContent()}
	{#if coverPreview}<img src={coverPreview} alt="Note cover" class="mb-3 max-h-48 w-full rounded-xl object-cover" />{/if}
	{#if audioPreviewUrl}<NoteAudio src={audioPreviewUrl} variant="preview" />{/if}
	<NoteBody note={{ ...note, id: `preview-${note.id}`, title, content: splitHashtags(content).content, tags: pendingTags, video: extractYouTubeId(video) ?? '', coverId: null, audioId: null }} variant="page" preview />
{/snippet}

{#if mobile && mobilePreviewOpen}
	<div
		class="fixed inset-0 z-[60] grid place-items-center bg-stone-900/40 p-4 backdrop-blur-md dark:bg-black/60"
		role="dialog"
		aria-modal="true"
		aria-label="Note preview"
		tabindex="-1"
		onclick={(event) => { if (event.target === event.currentTarget) mobilePreviewOpen = false; }}
		onkeydown={() => {}}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<section class="flex max-h-[85dvh] w-full max-w-2xl flex-col rounded-2xl bg-white p-5 shadow-xl dark:bg-stone-900">
			<header class="mb-4 flex items-center justify-between gap-2">
				<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Preview</h2>
				<button type="button" aria-label="Close preview" class="grid h-9 w-9 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" onclick={() => (mobilePreviewOpen = false)}><X class="h-4 w-4" /></button>
			</header>
			<div class="min-h-0 overflow-y-auto">{@render previewContent()}</div>
		</section>
	</div>
{/if}
