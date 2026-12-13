<script lang="ts">
	import Timeline from '$lib/components/Timeline.svelte';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import CollapsibleSection from '$lib/components/CollapsibleSection.svelte';
	import Star from '@lucide/svelte/icons/star';
	import Flag from '@lucide/svelte/icons/flag';
	import { getContext } from 'svelte';
	import { slide } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { APP_KEY, type AppContext } from '$lib/app-context';
	import { motionMs } from '$lib/motion';
	import type { Note, NoteComment, NoteKind } from '$lib/types';
	import type { NoteCursor } from '$lib/note-pager.svelte';
	import { connectivity } from '$lib/connectivity.svelte';

	type TimelineComment = Pick<NoteComment, 'id' | 'created_at' | 'note_id' | 'content'>;
	type Props = {
		data: {
			notes: Note[];
			comments: TimelineComment[];
			count: number;
			hasMore: boolean;
			nextCursor: NoteCursor | null;
			tag: string | null;
			publishedOnly: boolean;
			importantOnly: boolean;
			noteTypes: NoteKind[];
			offlineCopy: boolean;
			offlineSavedAt: number | null;
		};
	};
	let { data }: Props = $props();
	const readOnly = $derived(data.offlineCopy || (connectivity.initialized && !connectivity.online));

	// Notes live here. The header, market strip, composer and settings
	// stay in the app shell; this page only renders the notes column.
	const ctx = getContext<AppContext>(APP_KEY);
	const n = ctx.notes;
	const d = ctx.display;
	const featuredReadOnly = $derived(readOnly || n.featuredOffline);

	function togglePublished() {
		const next = new URL(page.url);
		if (data.publishedOnly) next.searchParams.delete('published');
		else next.searchParams.set('published', 'only');
		void goto(next, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function toggleImportant() {
		const next = new URL(page.url);
		if (data.importantOnly) next.searchParams.delete('important');
		else next.searchParams.set('important', 'only');
		void goto(next, { replaceState: true, noScroll: true, keepFocus: true });
	}

	const TYPE_OPTIONS: { value: NoteKind; label: string; short: string; dot: string }[] = [
		{ value: 'note', label: 'Normal note', short: 'Normal', dot: 'bg-stone-400 dark:bg-stone-500' },
		{ value: 'writing', label: 'Writing idea', short: 'Writing', dot: 'bg-violet-500' },
		{ value: 'essay', label: 'Essay', short: 'Essay', dot: 'bg-pink-500' }
	];
	const ALL_KINDS: NoteKind[] = TYPE_OPTIONS.map((o) => o.value);
	const selectedKinds = $derived(data.noteTypes?.length ? data.noteTypes : ALL_KINDS);
	const allKinds = $derived(selectedKinds.length >= 3);
	const typePillLabel = $derived(
		allKinds
			? 'Type'
			: TYPE_OPTIONS.filter((o) => selectedKinds.includes(o.value))
					.map((o) => o.short)
					.join(', ')
	);
	let typeOpen = $state(false);
	let typeWrap = $state<HTMLElement | null>(null);

	function applyTypes(kinds: NoteKind[]) {
		const next = new URL(page.url);
		if (kinds.length === 0 || kinds.length >= 3) next.searchParams.delete('types');
		else next.searchParams.set('types', kinds.join(','));
		void goto(next, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function toggleType(kind: NoteKind) {
		const next = new Set(selectedKinds);
		if (next.has(kind)) next.delete(kind);
		else next.add(kind);
		applyTypes(TYPE_OPTIONS.map((o) => o.value).filter((v) => next.has(v)));
	}

	function closeTypesOnOutside(event: PointerEvent) {
		if (typeOpen && typeWrap && event.target instanceof Node && !typeWrap.contains(event.target)) {
			typeOpen = false;
		}
	}
</script>

<svelte:window
	onpointerdown={closeTypesOnOutside}
	onkeydown={(event) => {
		if (event.key === 'Escape') typeOpen = false;
	}}
/>

{#if readOnly}
	<p class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100" role="status">
		Offline copy · {data.offlineSavedAt ? `saved ${new Date(data.offlineSavedAt).toLocaleString()}` : 'read from this device'}. Read-only.
	</p>
{/if}

{#if n.featured.length > 0}
	<section class="mt-5 mb-5" aria-label="Featured notes">
		<CollapsibleSection label="Featured" storageKey="ferm:featured-collapsed">
			{#snippet icon()}
				<Star class="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Featured" />
			{/snippet}
			{#if featuredReadOnly && !readOnly}
				<p class="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100" role="status">
					Saved Featured notes · read-only.
				</p>
			{/if}
			<Timeline
				notes={n.featured}
				onDelete={n.onDeleteNote}
				onFeature={n.onFeatureNote}
				onImportant={n.onImportantNote}
				onPublish={n.onPublishNote}
				onToggleComments={n.onToggleComments}
				onToggleMonospace={n.onToggleMonospace}
				onLoadMore={readOnly ? undefined : n.onLoadMore}
				hasMore={false}
				loadingMore={false}
				onRemoveTag={n.onRemoveTag}
				lang={d.lang}
				readOnly={featuredReadOnly}
			/>
		</CollapsibleSection>
	</section>
{/if}

<section>
	<div class="mb-2 flex items-center justify-between gap-2 px-1">
		<span class="flex flex-wrap items-center gap-2">
			<span class="text-[11px] tabular-nums text-stone-400 dark:text-stone-500">{n.notes.length} notes loaded</span>
			<button
				type="button"
				class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors {data.publishedOnly
					? 'border-emerald-600 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 dark:border-emerald-500 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400'
					: 'border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-stone-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40'}"
				aria-pressed={data.publishedOnly}
				title={data.publishedOnly ? 'Showing published notes only — click to show all' : 'Show published notes only'}
				onclick={togglePublished}
			>
				{#if data.publishedOnly}<Check class="h-3 w-3" />{/if}
				Published
			</button>
			<button
				type="button"
				class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors {data.importantOnly
					? 'border-red-600 bg-red-600 text-white shadow-sm hover:bg-red-700 dark:border-red-500 dark:bg-red-500 dark:text-red-950 dark:hover:bg-red-400'
					: 'border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-stone-900 dark:text-red-300 dark:hover:bg-red-950/40'}"
				aria-pressed={data.importantOnly}
				title={data.importantOnly ? 'Showing important notes only — click to show all' : 'Show important notes only'}
				onclick={toggleImportant}
			>
				<Flag class="h-3 w-3" />
				Important
			</button>
			<span bind:this={typeWrap} class="relative inline-block">
				<button
					type="button"
					class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors {!allKinds
						? 'border-stone-900 bg-stone-900 text-white shadow-sm hover:bg-stone-700 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300'
						: 'border-stone-300 bg-white text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800'}"
					aria-haspopup="true"
					aria-expanded={typeOpen}
					title={allKinds ? 'Filter by note type' : `Showing ${typePillLabel} only`}
					onclick={() => (typeOpen = !typeOpen)}
				>
					{typePillLabel}
					<ChevronDown class="h-3 w-3 transition-transform duration-200 motion-reduce:transition-none {typeOpen ? 'rotate-180' : ''}" />
				</button>
				{#if typeOpen}
					<div class="absolute left-0 top-full z-40 mt-1 w-52" transition:slide={{ duration: motionMs(180) }}>
						<div class="rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xl dark:border-stone-800 dark:bg-stone-900" role="group" aria-label="Note types">
							{#each TYPE_OPTIONS as option (option.value)}
								<label class="flex min-h-9 cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800">
									<input
										type="checkbox"
										checked={selectedKinds.includes(option.value)}
										onchange={() => toggleType(option.value)}
										class="h-3.5 w-3.5 shrink-0 accent-stone-900 dark:accent-stone-100"
									/>
									<span class="h-2 w-2 shrink-0 rounded-full {option.dot}"></span>
									{option.label}
								</label>
							{/each}
							{#if !allKinds}
								<button
									type="button"
									class="mt-0.5 w-full rounded-xl px-2.5 py-1.5 text-left text-[11px] font-medium text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
									onclick={() => applyTypes(ALL_KINDS)}
								>All types</button>
							{/if}
						</div>
					</div>
				{/if}
			</span>
		</span>
	</div>
	<Timeline
		notes={n.notes}
		comments={n.comments}
		onDelete={n.onDeleteNote}
		onFeature={n.onFeatureNote}
		onImportant={n.onImportantNote}
		onPublish={n.onPublishNote}
		onToggleComments={n.onToggleComments}
		onToggleMonospace={n.onToggleMonospace}
		onLoadMore={readOnly ? undefined : n.onLoadMore}
		hasMore={readOnly ? false : n.hasMore}
		loadingMore={n.loadingMore}
		onRemoveTag={n.onRemoveTag}
		lang={d.lang}
		{readOnly}
	/>
</section>
