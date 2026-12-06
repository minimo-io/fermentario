import { json } from '@sveltejs/kit';
import { getNote, listNoteComments, createNoteComment } from '$lib/server/db';

export async function GET({ params }) {
	return json({ comments: listNoteComments(params.id) });
}

export async function POST({ params, request }) {
	const note = getNote(params.id);
	if (!note) return json({ error: 'note not found' }, { status: 404 });
	if (note.commentsEnabled === false) return json({ error: 'comments are closed' }, { status: 403 });
	const body = await request.json();
	const comment = createNoteComment(params.id, String(body?.content ?? ''));
	if (!comment) return json({ error: 'note not found or empty comment' }, { status: 404 });
	return json({ comment }, { status: 201 });
}
