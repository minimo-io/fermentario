import { json } from '@sveltejs/kit';
import { deleteNote, getNote, setNoteTags, setNoteFeatured, setNoteImportant, setNotePublished, setNoteCommentsEnabled, setNoteVideo, setNoteTitle, setNoteKind, setNoteMonospace, setNoteIcon, updateNote } from '$lib/server/db';
import { splitHashtags } from '$lib/hashtags';
import { extractYouTubeId } from '$lib/youtube';
import { normalizeIcon } from '$lib/note-icon';

export async function GET({ params }) {
	const note = getNote(params.id);
	if (!note) return json({ error: 'not found' }, { status: 404 });
	return json({ note });
}

export async function PATCH({ params, request }) {
	let body: { content?: unknown; title?: unknown; kind?: unknown; featured?: unknown; important?: unknown; published?: unknown; video?: unknown; monospace?: unknown; commentsEnabled?: unknown; icon?: unknown; created_at?: unknown };
	try {
		body = await request.json();
	} catch {
		return json({ error: 'invalid body' }, { status: 400 });
	}
	let createdAt: number | undefined;
	if (body?.created_at !== undefined) {
		const n = Number(body.created_at);
		if (!Number.isFinite(n) || n <= 0) return json({ error: 'invalid date' }, { status: 400 });
		createdAt = Math.min(n, Date.now());
	}
	if (body?.kind !== undefined && body.kind !== 'note' && body.kind !== 'writing' && body.kind !== 'essay') {
		return json({ error: 'invalid note kind' }, { status: 400 });
	}
	const noteKind = typeof body?.kind === 'string' ? (body.kind as 'note' | 'writing' | 'essay') : undefined;
	// Flags and the title touch only their own columns.
	if (typeof body?.content !== 'string' && (typeof body?.featured === 'boolean' || typeof body?.important === 'boolean' || typeof body?.published === 'boolean' || typeof body?.video === 'string' || typeof body?.title === 'string' || typeof body?.kind === 'string' || typeof body?.monospace === 'boolean' || typeof body?.commentsEnabled === 'boolean' || typeof body?.icon === 'string')) {
		let note = getNote(params.id);
		if (!note) return json({ error: 'not found' }, { status: 404 });
		if (typeof body.featured === 'boolean') note = setNoteFeatured(params.id, body.featured) ?? note;
		if (typeof body.important === 'boolean') note = setNoteImportant(params.id, body.important) ?? note;
		if (typeof body.published === 'boolean') note = setNotePublished(params.id, body.published) ?? note;
		if (typeof body.commentsEnabled === 'boolean') note = setNoteCommentsEnabled(params.id, body.commentsEnabled) ?? note;
		if (typeof body.title === 'string') note = setNoteTitle(params.id, body.title) ?? note;
		if (noteKind) note = setNoteKind(params.id, noteKind) ?? note;
		if (typeof body.monospace === 'boolean') note = setNoteMonospace(params.id, body.monospace) ?? note;
		if (typeof body.icon === 'string') note = setNoteIcon(params.id, normalizeIcon(body.icon)) ?? note;
		if (typeof body.video === 'string') {
			const raw = body.video.trim();
			if (raw) {
				const id = extractYouTubeId(raw);
				if (!id) return json({ error: 'not a YouTube URL' }, { status: 400 });
				note = setNoteVideo(params.id, id) ?? note;
			} else {
				note = setNoteVideo(params.id, '') ?? note;
			}
		}
		return json({ note });
	}
	let raw = '';
	try {
		raw = String(body?.content ?? '').trim();
	} catch {
		return json({ error: 'invalid body' }, { status: 400 });
	}
	if (!raw) return json({ error: 'empty note' }, { status: 400 });
	const { content, tags } = splitHashtags(raw);
	if (!content) return json({ error: 'empty note' }, { status: 400 });

	let note = updateNote(params.id, content, createdAt, raw);
	if (!note) return json({ error: 'not found' }, { status: 404 });

	if (typeof body?.title === 'string') {
		note = setNoteTitle(note.id, body.title) ?? note;
	}

	if (noteKind) {
		note = setNoteKind(note.id, noteKind) ?? note;
	}

	if (typeof body?.icon === 'string') {
		note = setNoteIcon(note.id, normalizeIcon(body.icon)) ?? note;
	}

	if (typeof body?.video === 'string') {
		const raw = body.video.trim();
		if (raw) {
			const id = extractYouTubeId(raw);
			if (!id) return json({ error: 'not a YouTube URL' }, { status: 400 });
			setNoteVideo(note.id, id);
			note.video = id;
		} else {
			setNoteVideo(note.id, '');
			note.video = '';
		}
	}

	// After the clear, the tags are exactly the hashtags in the new text.
	setNoteTags(note.id, []);
	note.tags = [];
	if (tags.length > 0) {
		setNoteTags(note.id, tags);
		note.tags = tags;
	}

	return json({ note });
}

export async function DELETE({ params }) {
	const ok = deleteNote(params.id);
	if (!ok) return json({ error: 'not found' }, { status: 404 });
	return json({ ok: true });
}
