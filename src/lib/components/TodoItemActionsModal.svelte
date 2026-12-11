<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import Kbd from '$lib/components/Kbd.svelte';
	import Siren from '@lucide/svelte/icons/siren';
	import type { TodoItem } from '$lib/types';
	import { ACTION_MENU_KEYS, runActionMenuShortcut, type ActionMenuBinding } from '$lib/shortcuts';

	type Props = {
		item: TodoItem;
		mode: 'item' | 'progress' | 'detail';
		onClose: () => void;
		onOpenDetails?: (item: TodoItem) => void;
		onToggleUrgent: (item: TodoItem) => void;
		onToggleDone: (item: TodoItem) => void;
		onToggleProgress: (item: TodoItem) => void;
		onEdit?: (item: TodoItem) => void;
		onDelete: (item: TodoItem) => void;
	};

	let {
		item,
		mode,
		onClose,
		onOpenDetails,
		onToggleUrgent,
		onToggleDone,
		onToggleProgress,
		onEdit,
		onDelete
	}: Props = $props();

	function run(action: ((item: TodoItem) => void) | undefined) {
		if (!action) return;
		const selectedItem = item;
		onClose();
		action(selectedItem);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			onClose();
			return;
		}

		const keys = mode === 'progress' ? ACTION_MENU_KEYS.todoProgressItem : ACTION_MENU_KEYS.todoItem;
		const bindings: ActionMenuBinding[] = [];
		if (onOpenDetails) bindings.push({ key: keys.open, run: () => run(onOpenDetails) });
		bindings.push(
			{ key: keys.urgent, run: () => run(onToggleUrgent) },
			{ key: keys.done, run: () => run(onToggleDone) },
			{ key: keys.progress, run: () => run(onToggleProgress) }
		);
		if (onEdit) bindings.push({ key: ACTION_MENU_KEYS.todoItem.edit, run: () => run(onEdit) });
		runActionMenuShortcut(event, bindings);
	}
</script>

<div
	class="fixed inset-0 z-50 grid place-items-end bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4 sm:place-items-center"
	role="dialog"
	aria-modal="true"
	aria-label="Item actions"
	tabindex="-1"
	onclick={(event) => { if (event.target === event.currentTarget) onClose(); }}
	onkeydown={handleKeydown}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<div class="w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 p-2 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
		<div class="px-3.5 pb-2 pt-3">
			<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Item actions</h2>
			<p class="mt-0.5 line-clamp-2 text-xs text-stone-500 dark:text-stone-400">{item.content}</p>
		</div>
		<div class="flex flex-col">
			{#if onOpenDetails}
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => run(onOpenDetails)}
				>Open details<Kbd keys={[ACTION_MENU_KEYS.todoItem.open.toUpperCase()]} /></button>
			{/if}
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
				onclick={() => run(onToggleUrgent)}
			><Siren class="h-4 w-4" />{item.urgent ? 'Remove urgent' : 'Mark urgent'}<Kbd keys={[ACTION_MENU_KEYS.todoItem.urgent.toUpperCase()]} /></button>
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
				onclick={() => run(onToggleDone)}
			>{item.done ? 'Mark not done' : 'Mark done'}<Kbd keys={[ACTION_MENU_KEYS.todoItem.done.toUpperCase()]} /></button>
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
				onclick={() => run(onToggleProgress)}
			>{item.inProgress ? 'Mark as not in progress' : 'Mark in progress'}<Kbd keys={[ACTION_MENU_KEYS.todoItem.progress.toUpperCase()]} /></button>
			{#if onEdit}
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => run(onEdit)}
				>Edit<Kbd keys={[ACTION_MENU_KEYS.todoItem.edit.toUpperCase()]} /></button>
			{/if}
			<button
				type="button"
				class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
				onclick={() => run(onDelete)}
			>Delete</button>
		</div>
	</div>
</div>
