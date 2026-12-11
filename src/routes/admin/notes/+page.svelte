<script lang="ts">
	import Timeline from '$lib/components/Timeline.svelte';
	import Check from '@lucide/svelte/icons/check';
	import CollapsibleSection from '$lib/components/CollapsibleSection.svelte';
	import Star from '@lucide/svelte/icons/star';
	import Flag from '@lucide/svelte/icons/flag';
	import { getContext } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { APP_KEY, type AppContext } from '$lib/app-context';
	import type { Note, NoteComment } from '$lib/types';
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
</script>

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
