<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import Copy from '@lucide/svelte/icons/copy';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Star from '@lucide/svelte/icons/star';
	import Flag from '@lucide/svelte/icons/flag';
	import Globe from '@lucide/svelte/icons/globe';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import Printer from '@lucide/svelte/icons/printer';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import Trash from '@lucide/svelte/icons/trash';
	import Kbd from '$lib/components/Kbd.svelte';
	import { ACTION_MENU_KEYS, runActionMenuShortcut } from '$lib/shortcuts';
	import type { Note } from '$lib/types';

	type Props = {
		note: Note;
		onOpen?: (note: Note) => void;
		onListen: (note: Note) => void;
		onEdit: (note: Note) => void;
		onDelete: (note: Note) => void;
		onFeature: (note: Note) => void;
		onImportant: (note: Note) => Promise<unknown> | void;
		onPublish: (note: Note) => void;
		onToggleComments: (note: Note) => Promise<void>;
		onToggleMonospace: (note: Note) => Promise<void>;
		onClose: () => void;
	};
	let { note, onOpen, onListen, onEdit, onDelete, onFeature, onImportant, onPublish, onToggleComments, onToggleMonospace, onClose }: Props = $props();

	let copied = $state(false);
	let copyErr = $state('');
	let savingMonospace = $state(false);
	let monospaceError = $state('');
	let savingComments = $state(false);
	let commentsError = $state('');
	let savingImportant = $state(false);
	let importantError = $state('');

	async function toggleComments() {
		if (savingComments) return;
		savingComments = true;
		commentsError = '';
		try {
			await onToggleComments(note);
			onClose();
		} catch (e) {
			commentsError = (e as Error)?.message ?? 'Could not save note settings.';
		} finally {
			savingComments = false;
		}
	}

	async function toggleMonospace() {
		if (savingMonospace) return;
		savingMonospace = true;
		monospaceError = '';
		try {
			await onToggleMonospace(note);
			onClose();
		} catch (e) {
			monospaceError = (e as Error)?.message ?? 'Could not save note settings.';
		} finally {
			savingMonospace = false;
		}
	}

	async function toggleImportant() {
		if (savingImportant) return;
		savingImportant = true;
		importantError = '';
		try {
			await onImportant(note);
			onClose();
		} catch (e) {
			importantError = (e as Error)?.message ?? 'Could not save note settings.';
		} finally {
			savingImportant = false;
		}
	}

	async function copyNote() {
		try {
			await navigator.clipboard.writeText(note.content);
			copied = true;
			copyErr = '';
			setTimeout(() => (copied = false), 1500);
		} catch {
			copyErr = 'Could not copy — clipboard unavailable.';
		}
	}

	function onMenuKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			onClose();
			return;
		}
		runActionMenuShortcut(event, [
			...(onOpen ? [{ key: ACTION_MENU_KEYS.note.open, run: () => onOpen(note) }] : []),
			{ key: ACTION_MENU_KEYS.note.readAloud, run: () => onListen(note) },
			{ key: ACTION_MENU_KEYS.note.edit, run: () => onEdit(note) },
			{ key: ACTION_MENU_KEYS.note.comments, run: () => void toggleComments() },
			{ key: ACTION_MENU_KEYS.note.feature, run: () => onFeature(note) },
			{ key: ACTION_MENU_KEYS.note.publish, run: () => onPublish(note) }
		]);
	}
</script>

<div
	class="fixed inset-0 z-50 grid place-items-end bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4 sm:place-items-center"
	role="dialog"
	aria-modal="true"
	aria-label="Note actions"
	tabindex="-1"
	onclick={(e) => { if (e.target === e.currentTarget) onClose(); }}
	onkeydown={onMenuKeydown}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<div class="w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 p-2 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
		<div class="px-3.5 pb-2 pt-3">
			<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Note actions</h2>
		</div>
		<div class="flex flex-col">
			{#if onOpen}
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { onOpen(note); }}
				>
					<ArrowUpRight class="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" /> Open note
					<Kbd keys={[ACTION_MENU_KEYS.note.open.toUpperCase()]} />
				</button>
			{/if}
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
				onclick={() => { onListen(note); }}
			>
				<Volume2 class="h-4 w-4 text-stone-400 dark:text-stone-500" /> Read aloud
				<Kbd keys={[ACTION_MENU_KEYS.note.readAloud.toUpperCase()]} />
			</button>
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
				onclick={() => { onEdit(note); }}
			>
				<Pencil class="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" /> Edit
				<Kbd keys={[ACTION_MENU_KEYS.note.edit.toUpperCase()]} />
			</button>
			<button
				type="button"
				role="switch"
				aria-checked={note.commentsEnabled ?? true}
				disabled={savingComments}
				class="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-60"
				onclick={() => void toggleComments()}
			>
				<span class="flex items-center gap-3">
					<MessageCircle class="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" /> Comments
					<Kbd keys={[ACTION_MENU_KEYS.note.comments.toUpperCase()]} />
				</span>
				<span class="rounded-full px-2 py-0.5 text-xs {note.commentsEnabled === false ? 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400' : 'bg-stone-900 text-white dark:bg-stone-200 dark:text-stone-900'}">{savingComments ? 'Saving…' : note.commentsEnabled === false ? 'Off' : 'On'}</span>
			</button>
			<button
				type="button"
				role="switch"
				aria-checked={note.monospace ?? false}
				disabled={savingMonospace}
				class="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-60"
				onclick={() => void toggleMonospace()}
			>
				<span>Monospace font</span>
				<span class="rounded-full px-2 py-0.5 text-xs {note.monospace ? 'bg-stone-900 text-white dark:bg-stone-200 dark:text-stone-900' : 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'}">{savingMonospace ? 'Saving…' : note.monospace ? 'On' : 'Off'}</span>
			</button>
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
				onclick={() => { onFeature(note); }}
			>
				<Star class="h-4 w-4 fill-amber-400 text-amber-400" /> {note.featured ? 'Unfeature' : 'Feature'}
				<Kbd keys={[ACTION_MENU_KEYS.note.feature.toUpperCase()]} />
			</button>
			<button
				type="button"
				role="switch"
				aria-checked={note.important ?? false}
				disabled={savingImportant}
				class="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-60"
				onclick={() => void toggleImportant()}
			>
				<span class="flex items-center gap-3">
					<Flag class="h-4 w-4 shrink-0 text-red-500 dark:text-red-400" /> Important
				</span>
				<span class="rounded-full px-2 py-0.5 text-xs {note.important ? 'bg-red-600 text-white dark:bg-red-500 dark:text-red-950' : 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'}">{savingImportant ? 'Saving…' : note.important ? 'On' : 'Off'}</span>
			</button>
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
				onclick={() => { onPublish(note); }}
			>
				<Globe class="h-4 w-4 text-stone-400 dark:text-stone-500" /> {note.published ? 'Unpublish' : 'Publish'}
				<Kbd keys={[ACTION_MENU_KEYS.note.publish.toUpperCase()]} />
			</button>
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
				onclick={copyNote}
			>
				<Copy class="h-4 w-4 text-stone-400 dark:text-stone-500" /> {copied ? 'Copied' : 'Copy to clipboard'}
			</button>
			<a
				href={`/api/notes/${note.id}/print`}
				target="_blank"
				rel="noreferrer"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
				onclick={() => onClose()}
			>
				<Printer class="h-4 w-4 text-stone-400 dark:text-stone-500" /> Print / PDF
			</a>
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
				onclick={() => { onDelete(note); }}
			>
				<Trash class="h-4 w-4 shrink-0" /> Delete
			</button>
		</div>
		{#if copyErr}
			<p class="px-3.5 pb-2 pt-1 text-xs text-rose-500 dark:text-rose-400">{copyErr}</p>
		{/if}
		{#if monospaceError}
			<p role="alert" class="px-3.5 pb-2 pt-1 text-xs text-rose-500 dark:text-rose-400">{monospaceError}</p>
		{/if}
		{#if commentsError}
			<p role="alert" class="px-3.5 pb-2 pt-1 text-xs text-rose-500 dark:text-rose-400">{commentsError}</p>
		{/if}
		{#if importantError}
			<p role="alert" class="px-3.5 pb-2 pt-1 text-xs text-rose-500 dark:text-rose-400">{importantError}</p>
		{/if}
	</div>
</div>
