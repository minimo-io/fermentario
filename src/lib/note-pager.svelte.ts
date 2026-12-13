import type { Note, NoteComment, NoteKind } from '$lib/types';
import { loading } from '$lib/loading.svelte';

export const PAGE_SIZE = 50;

export interface NoteCursor {
	created_at: number;
	id: string;
}

export interface NotesPage {
	comments?: TimelineComment[];
	notes: Note[];
	count: number;
	hasMore: boolean;
	nextCursor: NoteCursor | null;
	tag: string | null;
}

export type TimelineComment = Pick<NoteComment, 'id' | 'created_at' | 'note_id' | 'content'>;

/** Cursor-paged note list shared by the timeline and the tag pages.
 *
 *  Runes live in class fields, so this file carries the `.svelte.ts` suffix. */
export class NotePager {
	notes = $state<Note[]>([]);
	comments = $state<TimelineComment[]>([]);
	timeline = false;
	cursor = $state<NoteCursor | null>(null);
	hasMore = $state(false);
	count = $state(0);
	loading = $state(false);
	tag: string | null;
	featured: 'only' | 'exclude' | null = null;
	/** `only` limits the pager to published notes (the admin filter pill). */
	published: 'only' | null = null;
	/** `only` limits the pager to important notes (the admin filter pill). */
	important: 'only' | null = null;
	/** A kind subset limits the pager to those note types (the Type filter);
	 *  null shows every type. */
	kinds: NoteKind[] | null = null;
	/** Identifies the query the loaded list belongs to. A different key
	 *  reseeds; the same key merges the fresh first page. */
	private pageKey: string | null = null;

	constructor(tag: string | null = null) {
		this.tag = tag;
	}

	seed(page: NotesPage): void {
		if (page.tag !== undefined) this.tag = page.tag ?? this.tag;
		this.notes = page.notes;
		this.comments = page.comments ?? [];
		this.cursor = page.nextCursor;
		this.hasMore = page.hasMore;
		this.count = page.count;
	}

	/** Apply a route load's first page. The same query updates known notes,
	 *  adds new ones and keeps the accumulated pages; a different query (the
	 *  Published filter) reseeds the list and its cursor. */
	applyPage(page: NotesPage & { publishedOnly?: boolean; importantOnly?: boolean; noteTypes?: NoteKind[] | null }, key: string): void {
		this.published = page.publishedOnly ? 'only' : null;
		this.important = page.importantOnly ? 'only' : null;
		this.kinds = page.noteTypes && page.noteTypes.length > 0 && page.noteTypes.length < 3 ? [...page.noteTypes] : null;
		if (key !== this.pageKey) {
			this.pageKey = key;
			this.seed(page);
			return;
		}
		const incoming = new Map(page.notes.map((n) => [n.id, n]));
		const merged = this.notes.map((n) => incoming.get(n.id) ?? n);
		const known = new Set(this.notes.map((n) => n.id));
		for (const n of page.notes) if (!known.has(n.id)) merged.push(n);
		const visible = merged.filter(
			(n) => (!this.published || n.published) && (!this.important || n.important) && (!this.kinds || this.kinds.includes(n.kind))
		);
		visible.sort(
			(a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1)
		);
		this.notes = visible;
		this.count = page.count;
		const comments = new Map(this.comments.map((c) => [c.id, c]));
		for (const c of page.comments ?? []) comments.set(c.id, c);
		this.comments = [...comments.values()].sort((a, b) => b.created_at - a.created_at);
		if (this.notes.length === 0) {
			this.cursor = page.nextCursor;
			this.hasMore = page.hasMore;
		}
	}

	/** Drop the loaded list so the next route load starts from scratch. */
	reset(): void {
		this.notes = [];
		this.comments = [];
		this.cursor = null;
		this.hasMore = false;
		this.count = 0;
		this.pageKey = null;
	}

	private async request(before: NoteCursor | null): Promise<NotesPage> {
		const q = new URLSearchParams({ limit: String(PAGE_SIZE), includeHighlights: '1' });
		if (before) {
			q.set('before', String(before.created_at));
			q.set('before_id', before.id);
		}
		if (this.tag) q.set('tag', this.tag);
		if (this.timeline) q.set('view', 'timeline');
		if (this.featured) q.set('featured', this.featured);
		if (this.published) q.set('published', this.published);
		if (this.important) q.set('important', this.important);
		if (this.kinds?.length) q.set('types', this.kinds.join(','));
		const res = await fetch(`/api/notes?${q.toString()}`);
		if (!res.ok) throw new Error('Failed to load notes.');
		return (await res.json()) as NotesPage;
	}

	async open(): Promise<void> {
		this.loading = true;
		try {
			this.seed(await loading.track(this.request(null)));
		} finally {
			this.loading = false;
		}
	}

	async loadMore(): Promise<void> {
		if (this.loading || !this.hasMore || !this.cursor) return;
		this.loading = true;
		try {
			const page = await loading.track(this.request(this.cursor));
			// A tag pager appends only matching notes, so a stale or mismatched
			// response can never mix unrelated notes into a tag page.
			const incoming = this.tag
				? page.notes.filter((n) => n.tags?.includes(this.tag as string))
				: page.notes;
			this.notes = [...this.notes, ...incoming];
			this.cursor = page.nextCursor;
			this.comments = [...this.comments, ...(page.comments ?? [])];
			this.hasMore = page.hasMore && !!page.nextCursor;
			this.count = page.count;
		} finally {
			this.loading = false;
		}
	}

	prepend(note: Note): void {
		this.notes = [note, ...this.notes];
		this.count += 1;
	}

	remove(id: string): void {
		if (!this.notes.some((n) => n.id === id)) return;
		this.notes = this.notes.filter((n) => n.id !== id);
		this.count = Math.max(0, this.count - 1);
	}

	patch(note: Note): void {
		this.notes = this.notes.map((n) => (n.id === note.id ? note : n));
	}

	/** Replace a loaded note and restore `created_at DESC, id DESC` order.
	 *  When the new time is older than the loaded page and more pages exist,
	 *  remove the row instead: inserting it would leave a gap and a duplicate
	 *  on the next load. Returns whether the note stayed on screen. */
	replaceSorted(note: Note): boolean {
		if (!this.notes.some((n) => n.id === note.id)) return false;
		const rest = this.notes.filter((n) => n.id !== note.id);
		const last = rest[rest.length - 1];
		const afterLast =
			!!last &&
			(note.created_at < last.created_at ||
				(note.created_at === last.created_at && note.id < last.id));
		if (this.hasMore && afterLast) {
			this.notes = rest;
			return false;
		}
		const at = rest.findIndex(
			(n) => n.created_at < note.created_at || (n.created_at === note.created_at && n.id < note.id)
		);
		this.notes =
			at === -1
				? [...rest, note]
				: [...rest.slice(0, at), note, ...rest.slice(at)];
		return true;
	}

	/** Swap an entry that is still listed under a temporary id for the stored
	 *  note. The ids differ, so `patch` can never match an optimistic entry —
	 *  without this it keeps its `pending` flag forever. */
	replace(fromId: string, note: Note): void {
		this.notes = this.notes.map((n) => (n.id === fromId ? note : n));
	}

	hasTag(note: Note, tag = this.tag): boolean {
		return !!tag && !!note.tags?.includes(tag);
	}

	/** Quiet refresh of the first page: updates notes already on screen and
	 *  ignores the rest, so background model tags never collapse a long list. */
	async sync(): Promise<void> {
		const page = await this.request(null);
		const known = new Map(page.notes.map((n) => [n.id, n]));
		// A temp card the server does not know never reached storage: the POST
		// died mid-flight. Keep every other note untouched.
		this.notes = this.notes
			.filter((n) => known.has(n.id) || !(n.pending && n.id.startsWith('tmp-')))
			.map((n) => known.get(n.id) ?? n);
		this.count = page.count;
	}
}
