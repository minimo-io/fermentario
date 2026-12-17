<script lang="ts">
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import { miniApps } from '$lib/mini-apps.svelte';
	import { page } from '$app/state';
	import { timeTracker } from '$lib/time-tracker.svelte';
	import { newNote } from '$lib/new-note.svelte';
	import { vault } from '$lib/vault.svelte';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';

	let pressTimer: ReturnType<typeof setTimeout> | undefined;
	let suppressClick = false;
	let suppressClickTimer: ReturnType<typeof setTimeout> | undefined;
	let pressOrigin: { x: number; y: number } | null = null;

	function askFromCurrentPage() {
		const context = miniApps.currentNoteContext;
		if (context) {
			miniApps.askAgent(
				`I am viewing the note "${context.title}" (ID: ${context.id}) at /admin/notes/${context.id}. Use this as the current note context for my request. Here is the current note content:\n\n${context.content}\n\nI want help with this note.`
			);
			return;
		}
		const location = `${page.url.pathname}${page.url.hash}`;
		miniApps.askAgent(`I am currently viewing ${location}. Use this page as context for my request.`);
	}

	function onPointerDown(event: PointerEvent) {
		if (event.button !== 0) return;
		clearTimeout(pressTimer);
		clearTimeout(suppressClickTimer);
		suppressClick = false;
		pressOrigin = { x: event.clientX, y: event.clientY };
		pressTimer = setTimeout(() => {
			pressTimer = undefined;
			pressOrigin = null;
			suppressClick = true;
			askFromCurrentPage();
		}, 550);
	}

	function onPointerMove(event: PointerEvent) {
		if (!pressTimer || !pressOrigin) return;
		if (Math.abs(event.clientX - pressOrigin.x) > 10 || Math.abs(event.clientY - pressOrigin.y) > 10) {
			clearTimeout(pressTimer);
			pressTimer = undefined;
			pressOrigin = null;
		}
	}

	function onPointerUp() {
		clearTimeout(pressTimer);
		pressTimer = undefined;
		pressOrigin = null;
		if (suppressClick) {
			suppressClickTimer = setTimeout(() => (suppressClick = false), 700);
		}
	}

	function onClick() {
		if (suppressClick) {
			suppressClick = false;
			clearTimeout(suppressClickTimer);
			return;
		}
		miniApps.openModal();
	}

</script>

<button
	type="button"
	class="pointer-events-auto fixed right-4 z-20 grid h-12 w-12 place-items-center rounded-full bg-stone-900 text-white shadow-lg shadow-stone-900/20 hover:bg-stone-800 dark:bg-stone-700 dark:hover:bg-stone-600 sm:right-6"
	style="bottom: 1.5rem; -webkit-touch-callout: none; touch-action: manipulation;"
	aria-label={vault.unlocked ? 'Open mini apps. Hold to ask the agent. Password vault is unlocked' : 'Open mini apps. Hold to ask the agent'}
	aria-haspopup="dialog"
	title="Tap for mini apps · hold for Ask"
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
	onpointerleave={onPointerUp}
	oncontextmenu={(event) => event.preventDefault()}
	onclick={onClick}
>
	<LayoutGrid class="h-5 w-5" />
	{#if vault.unlocked}
		<span class="absolute -left-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-rose-600 text-white ring-2 ring-white dark:ring-stone-950" aria-hidden="true"><ShieldAlert class="h-3.5 w-3.5" /></span>
	{/if}
	{#if timeTracker.chiming || newNote.hasDraft || timeTracker.running || miniApps.agentChatActive}
		<span
			class="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full ring-2 ring-white dark:ring-stone-950 {timeTracker.chiming
				? 'bg-amber-400'
				: newNote.hasDraft ? 'bg-lime-400' : 'bg-emerald-500'}"
			aria-label={timeTracker.chiming ? 'The timer is chiming' : newNote.hasDraft ? 'A note draft is waiting' : miniApps.agentChatActive ? 'The agent is answering' : 'A mini app is running'}
		></span>
		{#if timeTracker.chiming}
			<span class="absolute -right-0.5 -top-0.5 h-3 w-3 animate-ping rounded-full bg-amber-400/70 motion-reduce:animate-none"></span>
		{/if}
	{/if}
</button>
