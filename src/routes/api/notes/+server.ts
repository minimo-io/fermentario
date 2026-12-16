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
import { MAX_AUDIO_BYTES, validateAudioUpload } from '$lib/note-audio';
import { normalizeIcon } from '$lib/note-icon';
import { writingTitleFromText } from '$lib/writing-title';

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
	const rawKind = url.searchParams.get('kind');
	const kind = rawKind === 'note' || rawKind === 'writing' || rawKind === 'essay' ? rawKind : undefined;
	// Timeline type multiselect: a comma list of kinds. An absent, empty,
	// invalid-only, or all-kinds value means no kind filter.
	const rawTypes = url.searchParams.get('types');
	const validTypes = [...new Set((rawTypes ?? '').split(',').map((s) => s.trim()).filter((s) => s === 'note' || s === 'writing' || s === 'essay'))] as ('note' | 'writing' | 'essay')[];
	const timelineKinds = rawTypes !== null && validTypes.length > 0 && validTypes.length < 3 ? validTypes : null;

	if (rawTag) {
		// A tag page is already filtered: the background embedding pass would
		// only burn CPU, and every page of the cursor is filtered on the server.
		const tag = rawTag.slice(0, MAX_TAG_FILTER);
		const page = listNotesPage({ limit, before, beforeId, tag, kind, featured, published, important });
		return json({
			...page,
			notes: includeHighlights ? withHighlights(page.notes) : page.notes,
			count: countNotesByTag(tag),
			tag
		});
	}

	const page = url.searchParams.get('view') === 'timeline'
		? listTimelinePage(limit, before, beforeId, published === 'only', important === 'only', timelineKinds)
		: listNotesPage({ limit, before, beforeId, kind, featured, published, important });
	return json({
		...page,
		notes: includeHighlights ? withHighlights(page.notes) : page.notes,
		count: countNotes(),
		tag: null
	});
}

export async function POST({ request }) {
	let body: { content?: unknown; photo?: unknown; created_at?: unknown; icon?: unknown; video?: unknown; kind?: unknown; title?: unknown };
	let audioFile: File | null = null;
	const contentType = request.headers.get('content-type') ?? '';
	if (contentType.includes('multipart/form-data')) {
		const form = await request.formData().catch(() => null);
		if (!form) return json({ error: 'invalid body' }, { status: 400 });
		const entry = form.get('audio');
		if (entry !== null) {
			if (!(entry instanceof File)) return json({ error: 'invalid audio file' }, { status: 400 });
			if (entry.size > MAX_AUDIO_BYTES) return json({ error: 'Audio file is larger than 10 MB.' }, { status: 400 });
			audioFile = entry;
		}
		body = {
			content: form.get('content') ?? undefined,
			photo: form.get('photo') ?? undefined,
			created_at: form.get('created_at') ?? undefined,
			icon: form.get('icon') ?? undefined,
			video: form.get('video') ?? undefined,
			kind: form.get('kind') ?? undefined,
			title: form.get('title') ?? undefined
		};
	} else {
		try {
			body = await request.json();
		} catch {
			return json({ error: 'invalid body' }, { status: 400 });
		}
	}
	const raw = String(body?.content ?? '').trim();
	if (!raw) {
		return json({ error: 'empty note' }, { status: 400 });
	}
	const kind = body?.kind === undefined ? 'note' : body.kind;
	if (kind !== 'note' && kind !== 'writing' && kind !== 'essay') return json({ error: 'invalid note kind' }, { status: 400 });
	if (body?.title !== undefined && typeof body.title !== 'string') return json({ error: 'title must be text' }, { status: 400 });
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
	let audio: { bytes: Uint8Array; mime: string; filename: string } | undefined;
	if (audioFile) {
		const bytes = new Uint8Array(await audioFile.arrayBuffer());
		const checked = validateAudioUpload(bytes, audioFile.type, audioFile.name);
		if (!checked.ok) return json({ error: checked.error }, { status: 400 });
		audio = { bytes, mime: checked.mime, filename: checked.filename };
	}
	const created = Number(body?.created_at) || Date.now();
	const icon = normalizeIcon(body?.icon);
	const requestedTitle = typeof body?.title === 'string' ? body.title.trim() : '';
	const title = requestedTitle || (kind === 'writing' ? writingTitleFromText(raw) : '');
	const note = createNote(content, created, cover ?? undefined, raw, icon, kind, title, audio);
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
