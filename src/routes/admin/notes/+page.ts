import { browser } from '$app/environment';
import type { PageLoad } from './$types';
import type { Note, NoteComment } from '$lib/types';
import { PAGE_SIZE } from '$lib/note-pager.svelte';
import { offlineNotes } from '$lib/offline-notes.svelte';

type TimelineComment = Pick<NoteComment, 'id' | 'created_at' | 'note_id' | 'content'>;

/** The first page of the notes timeline. `depends('app:notes')` lets the
 *  global New note action invalidate this load from any route; the page then
 *  merges the fresh first page into the shared pager, so a new note appears
 *  without a reload and without a route or filter check. */
export const load: PageLoad = async ({ fetch, url, depends, parent }) => {
	depends('app:notes');
	const parentData = await parent();
	const journalId = parentData.journalId ?? offlineNotes.activeJournalId;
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
	async function loadOfflineTimeline() {
		let notes = await offlineNotes.getNotes('recent', journalId);
		if (publishedOnly) notes = notes.filter((note) => note.published);
		if (importantOnly) notes = notes.filter((note) => note.important);
		const summary = await offlineNotes.getPackSummary(journalId);
		return {
			notes,
			comments: [] as TimelineComment[],
			count: notes.length,
			hasMore: false,
			nextCursor: null,
			tag: null,
			publishedOnly,
			importantOnly,
			offlineCopy: true,
			offlineSavedAt: summary?.savedAt ?? null
		};
	}
	let res: Response;
	try {
		res = await fetch(`/api/notes?${q.toString()}`);
	} catch {
		if (!browser) {
			return {
				notes: [] as Note[],
				comments: [] as TimelineComment[],
				count: 0,
				hasMore: false,
				nextCursor: null,
				tag: null,
				publishedOnly,
				importantOnly,
				offlineCopy: true,
				offlineSavedAt: null
			};
		}
		return loadOfflineTimeline();
	}
	if (!res.ok) {
		if (browser && res.status >= 500) return loadOfflineTimeline();
		return {
			notes: [] as Note[],
			comments: [] as TimelineComment[],
			count: 0,
			hasMore: false,
			nextCursor: null,
			tag: null,
			publishedOnly,
			importantOnly,
			offlineCopy: false,
			offlineSavedAt: null
		};
	}
	const d = await res.json();
	const notes = (d.notes ?? []) as Note[];
	const comments = (d.comments ?? []) as TimelineComment[];
	return {
		notes,
		comments,
		count: d.count ?? 0,
		hasMore: !!d.hasMore,
		nextCursor: d.nextCursor ?? null,
		tag: null,
		publishedOnly,
		importantOnly,
		offlineCopy: false,
		offlineSavedAt: null
	};
};
