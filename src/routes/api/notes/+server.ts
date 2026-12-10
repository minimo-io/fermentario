import { json } from '@sveltejs/kit';
import {
	createNote,
	listNotesPage,
	listTimelinePage,
	countNotes,
	countNotesByTag,
	getDb,
	setNoteTags,
	setNoteVideo
} from '$lib/server/db';
import { splitHashtags } from '$lib/hashtags';
import { extractYouTubeId } from '$lib/youtube';
import { decodePhotoUrl } from '$lib/stock-photo';
import { normalizeIcon } from '$lib/note-icon';

const MAX_TAG_FILTER = 60;

type HighlightRow = {
	id: string;
	note_id: string;
	quote: string;
	prefix: string;
	suffix: string;
};

function withHighlights<T extends { id: string }>(notes: T[]) {
	if (notes.length === 0) return notes;
	const ids = notes.map((note) => note.id);
	const rows = getDb()
		.prepare(
			`SELECT id, note_id, quote, prefix, suffix
			 FROM note_highlights
			 WHERE note_id IN (${ids.map(() => '?').join(',')})
			 ORDER BY created_at`
		)
		.all(...ids) as unknown as HighlightRow[];
	const grouped = new Map<string, Omit<HighlightRow, 'note_id'>[]>();
	for (const { note_id, ...highlight } of rows) {
		const items = grouped.get(note_id) ?? [];
		items.push(highlight);
		grouped.set(note_id, items);
	}
	return notes.map((note) => {
		const highlights = grouped.get(note.id);
		return highlights?.length ? { ...note, highlights } : note;
	});
}

function num(value: string | null): number | null {
	if (value === null || value.trim() === '') return null;
	const n = Number(value);
	return Number.isFinite(n) ? n : null;
}

export async function GET({ url }) {
	const limit = num(url.searchParams.get('limit')) ?? 50;
	const includeHighlights = url.searchParams.get('includeHighlights') === '1';
	const before = num(url.searchParams.get('before'));
	const beforeId = url.searchParams.get('before_id');
	const rawTag = (url.searchParams.get('tag') ?? '').trim().toLowerCase();
	const rawFeatured = url.searchParams.get('featured');
	const featured = rawFeatured === 'only' || rawFeatured === 'exclude' ? rawFeatured : undefined;
	const rawPublished = url.searchParams.get('published');
	const published = rawPublished === 'only' || rawPublished === 'exclude' ? rawPublished : undefined;
	const rawImportant = url.searchParams.get('important');
	const important = rawImportant === 'only' || rawImportant === 'exclude' ? rawImportant : undefined;

	if (rawTag) {
		// A tag page is already filtered: the background embedding pass would
		// only burn CPU, and every page of the cursor is filtered on the server.
		const tag = rawTag.slice(0, MAX_TAG_FILTER);
		const page = listNotesPage({ limit, before, beforeId, tag, featured, published, important });
		return json({
			...page,
			notes: includeHighlights ? withHighlights(page.notes) : page.notes,
			count: countNotesByTag(tag),
			tag
		});
	}

	const page = url.searchParams.get('view') === 'timeline'
		? listTimelinePage(limit, before, beforeId, published === 'only', important === 'only')
		: listNotesPage({ limit, before, beforeId, featured, published, important });
	return json({
		...page,
		notes: includeHighlights ? withHighlights(page.notes) : page.notes,
		count: countNotes(),
		tag: null
	});
}

export async function POST({ request }) {
	const body = await request.json();
	const raw = String(body?.content ?? '').trim();
	if (!raw) {
		return json({ error: 'empty note' }, { status: 400 });
	}
	const { content, tags } = splitHashtags(raw);
	if (!content) {
		return json({ error: 'empty note' }, { status: 400 });
	}
	let cover: ReturnType<typeof decodePhotoUrl> = null;
	if (body?.photo !== undefined) {
		if (typeof body.photo !== 'string' || !(cover = decodePhotoUrl(body.photo))) {
			return json({ error: 'photo must be a JPEG, PNG or WebP data URL under 4 MB' }, { status: 400 });
		}
	}
	const created = Number(body?.created_at) || Date.now();
	const icon = normalizeIcon(body?.icon);
	const note = createNote(content, created, cover ?? undefined, raw, icon);
	if (typeof body?.video === 'string' && body.video.trim()) {
		const id = extractYouTubeId(body.video);
		if (!id) return json({ error: 'not a YouTube URL' }, { status: 400 });
		setNoteVideo(note.id, id);
		note.video = id;
	}
	if (tags.length > 0) {
		// Tags come only from hashtags the user typed in the note.
		setNoteTags(note.id, tags);
		note.tags = tags;
	}
	return json({ note }, { status: 201 });
}
