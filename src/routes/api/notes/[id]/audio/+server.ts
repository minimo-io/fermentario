import { json } from '@sveltejs/kit';
import { getNote, removeNoteAudio, setNoteAudio } from '$lib/server/db';
import { MAX_AUDIO_BYTES, validateAudioUpload } from '$lib/note-audio';

/** Set (replacing) a note's audio file. Accepts multipart FormData (`audio` or `file`). */
export async function POST({ params, request }) {
	const note = getNote(params.id);
	if (!note) return json({ error: 'not found' }, { status: 404 });
	const form = await request.formData().catch(() => null);
	const entry = form?.get('audio') ?? form?.get('file');
	if (!(entry instanceof File)) {
		return json({ error: 'No audio file.' }, { status: 400 });
	}
	if (entry.size > MAX_AUDIO_BYTES) {
		return json({ error: 'Audio file is larger than 10 MB.' }, { status: 400 });
	}
	const bytes = new Uint8Array(await entry.arrayBuffer());
	const checked = validateAudioUpload(bytes, entry.type, entry.name);
	if (!checked.ok) return json({ error: checked.error }, { status: 400 });
	const saved = setNoteAudio(params.id, bytes, checked.mime, checked.filename);
	if (!saved) return json({ error: 'not found' }, { status: 404 });
	return json(saved, { status: 201 });
}

export async function DELETE({ params }) {
	const note = getNote(params.id);
	if (!note) return json({ error: 'not found' }, { status: 404 });
	removeNoteAudio(params.id);
	return json({ ok: true });
}
