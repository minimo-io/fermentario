import type { PageLoad } from './$types';
import type { Note, NoteComment } from '$lib/types';
import { PAGE_SIZE } from '$lib/note-pager.svelte';

type TimelineComment = Pick<NoteComment, 'id' | 'created_at' | 'note_id' | 'content'>;

/** The first page of the notes timeline. `depends('app:notes')` lets the
 *  global New note action invalidate this load from any route; the page then
 *  merges the fresh first page into the shared pager, so a new note appears
 *  without a reload and without a route or filter check. */
export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:notes');
	const publishedOnly = url.searchParams.get('published') === 'only';
	const importantOnly = url.searchParams.get('important') === 'only';
	const q = new URLSearchParams({
		limit: String(PAGE_SIZE),
		view: 'timeline',
		featured: 'exclude',
		includeHighlights: '1'
	});
	if (publishedOnly) q.set('published', 'only');
	if (importantOnly) q.set('important', 'only');
	const res = await fetch(`/api/notes?${q.toString()}`);
	if (!res.ok) {
		return {
			notes: [] as Note[],
			comments: [] as TimelineComment[],
			count: 0,
			hasMore: false,
			nextCursor: null,
			tag: null,
			publishedOnly,
			importantOnly
		};
	}
	const d = await res.json();
	return {
		notes: (d.notes ?? []) as Note[],
		comments: (d.comments ?? []) as TimelineComment[],
		count: d.count ?? 0,
		hasMore: !!d.hasMore,
		nextCursor: d.nextCursor ?? null,
		tag: null,
		publishedOnly,
		importantOnly
	};
};
