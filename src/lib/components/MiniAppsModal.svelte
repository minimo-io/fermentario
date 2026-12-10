<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { onMount } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import { miniApps, openLatestNote, openMiniApp } from '$lib/mini-apps.svelte';
	import { shortcutKeys } from '$lib/shortcuts';
	import { isAppleDevice } from '$lib/platform';
	import Kbd from '$lib/components/Kbd.svelte';
	import { timeTracker } from '$lib/time-tracker.svelte';
	import { newNote } from '$lib/new-note.svelte';
	import { vault } from '$lib/vault.svelte';
	import { page } from '$app/state';
	import { urgentTasks } from '$lib/urgent-tasks.svelte';

	function close() {
		miniApps.closeModal();
	}

	function isRunning(id: string): boolean {
		return (id === 'time-tracker' && !!timeTracker.running) ||
			(id === 'agent-chat' && miniApps.agentChatActive);
	}

	let apple = $state(false);
	onMount(() => {
		apple = isAppleDevice();
	});

	const latest = $derived(miniApps.latestUsedId());
	const inAdmin = $derived(page.url.pathname.startsWith('/admin'));
	const apps = $derived(miniApps.orderedApps(inAdmin));
</script>

<svelte:window
	onkeydown={(e) => {
		if (miniApps.open && e.key === 'Escape') close();
	}}
/>

{#if miniApps.open}
	<div
		class="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-4 backdrop-blur-md dark:bg-black/60 sm:items-center"
		role="dialog"
		aria-modal="true"
		aria-label="Mini apps"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) close(); }}
		onkeydown={(e) => { if (e.key === 'Escape') close(); }}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<div
			class="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl dark:bg-stone-900"
			transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}
		>
			<div class="mb-3 flex items-center justify-between">
				<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Mini apps</h2>
				<button
					type="button"
					class="grid h-7 w-7 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
					aria-label="Close"
					onclick={close}
				><X class="h-4 w-4" /></button>
			</div>

			<ul class="space-y-1">
				{#each apps as app (app.id)}
					{@const Icon = app.icon}
					{@const running = isRunning(app.id)}
					{@const primary = app.id === 'agent-chat'}
					<li>
						<button
							type="button"
							class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left {primary
								? 'bg-stone-900 text-white shadow-sm hover:bg-stone-800 dark:bg-stone-800 dark:text-white dark:hover:bg-stone-700'
								: 'hover:bg-stone-100 dark:hover:bg-stone-800'}"
							onclick={() => openMiniApp(app)}
						>
							<span class="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl {primary
								? 'bg-white/15 text-white'
								: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200'}">
								<Icon class="h-4.5 w-4.5" />
								{#if running}
									<span class="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-stone-900" aria-label="Running"></span>
								{/if}
							</span>
							<span class="min-w-0 flex-1">
								<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
									<span class="whitespace-nowrap text-sm font-medium {primary
										? 'text-white'
										: 'text-stone-900 dark:text-stone-100'}">{app.label}</span>
									<span class="flex flex-wrap items-center gap-1">
										{#if app.id === 'new-note' && newNote.hasDraft}
											<span class="shrink-0 whitespace-nowrap rounded-full bg-lime-100 px-2 py-0.5 text-[10px] font-medium text-lime-800 dark:bg-lime-950/50 dark:text-lime-300">Draft</span>
										{/if}
										{#if app.id === 'vault' && vault.unlocked}
											<span class="shrink-0 whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">Unlocked</span>
										{/if}
										{#if latest === app.id}
											<span class="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">Latest used</span>
										{/if}
										{#if app.id === 'time-tracker' && timeTracker.chiming}
											<span class="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">Chiming</span>
										{:else if running}
											<span class="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">Running</span>
										{/if}
									</span>
								</span>
								<span class="mt-0.5 block text-[12px] {primary
									? 'text-stone-300'
									: 'text-stone-500 dark:text-stone-400'}">{app.description}</span>
							</span>
							{#if app.shortcut}
								<span class="shrink-0 self-center"><Kbd keys={shortcutKeys(app.shortcut, apple)} /></span>
							{/if}
						</button>
						{#if app.id === 'new-note' && miniApps.latestNote}
							<button
								type="button"
								class="ml-[3.75rem] -mt-1 mb-1 rounded-full border border-stone-200 px-2 py-0.5 text-[10px] font-medium leading-4 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
								aria-label="Open latest note"
								onclick={openLatestNote}
							>Latest note</button>
						{/if}
					</li>
				{/each}
			</ul>
			{#if inAdmin && urgentTasks.items.length > 0}
				<section class="mt-4 border-t border-rose-200 pt-3 dark:border-rose-900/70" aria-label="Urgent tasks">
					<h3 class="mb-2 text-[11px] font-bold uppercase tracking-widest text-rose-700 dark:text-rose-300">Urgent tasks</h3>
					<ul class="space-y-1.5">
						{#each urgentTasks.items as item (item.id)}
							<li>
								<a
									href={`/admin/todo/task/${item.id}`}
									class="block rounded-xl border border-rose-200/80 bg-rose-50/80 px-3 py-2 text-sm font-medium leading-snug text-rose-950 hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/35 dark:text-rose-100 dark:hover:bg-rose-950/60"
								>
									{item.content}
									<span class="mt-0.5 block text-[11px] font-normal text-rose-700 dark:text-rose-300">{item.groupName}</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
	</div>
{/if}
