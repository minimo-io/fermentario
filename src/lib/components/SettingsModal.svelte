<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import type { ContentWidth } from '$lib/display';
	import type { Theme } from '$lib/theme';
	import LanguagePanel from '$lib/components/LanguagePanel.svelte';
	import RipioPanel from '$lib/components/RipioPanel.svelte';
	import NostrPanel from '$lib/components/NostrPanel.svelte';
	import DatabasePanel from '$lib/components/DatabasePanel.svelte';
	import VoicePanel from '$lib/components/VoicePanel.svelte';
	import TelegramPanel from '$lib/components/TelegramPanel.svelte';
	import type { SpeechLang } from '$lib/speech';

	type Lang = 'en' | 'es' | 'pt';
	type Tab = 'general' | 'voice' | 'trading' | 'nostr' | 'notifications' | 'database';

	type Props = {
		entriesLang: Lang;
		voiceURI: string;
		contentWidth: ContentWidth;
		theme: Theme;
		notePreview: boolean;
		onNotePreview: (enabled: boolean) => void;
		sections: { id: string; label: string }[];
		motto: string;
		mantraNoteId: string | null;
		tab: Tab;
		onTab: (t: Tab) => void;
		onClose: () => void;
		onSaveReminder: (value: string, mantraNoteId: string | null) => Promise<void>;
		onSaveLanguages: (p: { entriesLang: Lang }) => void;
		onVoice: (voiceURI: string) => void;
		onWidth: (w: ContentWidth) => void;
		onSections: (ids: string[]) => void;
		onTheme: (t: Theme) => void;
		onRestoreStart: (file: File) => void;
	};
	let {
		entriesLang, voiceURI, contentWidth, theme, sections, notePreview, onNotePreview,
		motto, mantraNoteId, tab,
		onTab, onClose, onVoice,
		onSaveReminder, onSaveLanguages, onWidth, onSections, onTheme, onRestoreStart
	}: Props = $props();

	const TABS: { id: Tab; label: string }[] = [
		{ id: 'general', label: 'General' },
		{ id: 'voice', label: 'Voice' },
		{ id: 'trading', label: 'Trading' },
		{ id: 'nostr', label: 'Nostr' },
		{ id: 'notifications', label: 'Notifications' },
		{ id: 'database', label: 'Database' }
	];

	// The tabs differ in height. Auto height cannot transition, so the
	// measured pixel height drives a CSS height transition on every switch.
	// A ResizeObserver keeps the box honest when a panel grows AFTER mount
	// (async status chips, result lines) — measuring only on tab change
	// clipped that late content inside the fixed height.
	let bodyEl = $state<HTMLDivElement | null>(null);
	let bodyH = $state<number | null>(null);
	$effect(() => {
		void tab;
		if (bodyEl) bodyH = bodyEl.scrollHeight;
	});
	$effect(() => {
		if (!bodyEl || typeof ResizeObserver === 'undefined') return;
		const target = bodyEl.firstElementChild ?? bodyEl;
		const ro = new ResizeObserver(() => (bodyH = bodyEl!.scrollHeight));
		ro.observe(target);
		return () => ro.disconnect();
	});
</script>

<div
	class="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4"
	role="dialog"
	aria-modal="true"
	tabindex="-1"
	onclick={(e) => { if (e.target === e.currentTarget) onClose(); }}
	onkeydown={(e) => { if (e.key === 'Escape') onClose(); }}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<div class="w-full max-w-2xl rounded-2xl bg-white dark:bg-stone-900 p-5 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
		<div class="mb-4 flex items-center justify-between">
			<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Settings</h2>
			<button class="text-stone-400 dark:text-stone-500 hover:text-stone-600 dark:hover:text-stone-300" aria-label="Close" onclick={onClose}>&times;</button>
		</div>

		<div class="no-scrollbar -mx-1 mb-4 flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Settings">
			{#each TABS as t (t.id)}
				<button
					role="tab"
					aria-selected={tab === t.id}
					class="inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium select-none {tab === t.id ? 'bg-stone-900 dark:bg-stone-700 text-white' : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'}"
					onclick={() => onTab(t.id)}
				>{t.label}</button>
			{/each}
		</div>

		<div
			class="overflow-hidden transition-[height] duration-200 ease-out motion-reduce:transition-none"
			style={bodyH !== null ? `height: ${bodyH}px` : ''}
		>
			<div bind:this={bodyEl}>
				{#if tab === 'general'}
					<LanguagePanel {entriesLang} {contentWidth} {theme} {sections} {motto} {mantraNoteId} {notePreview} {onNotePreview} {onSaveReminder} onSave={onSaveLanguages} {onWidth} {onSections} {onTheme} />
				{:else if tab === 'voice'}
					<VoicePanel lang={entriesLang as SpeechLang} {voiceURI} {onVoice} />
				{:else if tab === 'trading'}
					<RipioPanel />
				{:else if tab === 'nostr'}
					<NostrPanel />
				{:else if tab === 'notifications'}
					<TelegramPanel />
				{:else}
					<DatabasePanel {onRestoreStart} />
				{/if}
			</div>
		</div>
	</div>
</div>
