import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/journal-store';

export async function PATCH({ params, request }) {
	const body = await request.json().catch(() => null);
	const db = getDb();
	if (typeof body?.content === 'string' && body.content.trim()) {
		db.prepare('UPDATE library_bookmark_comments SET content = ? WHERE id = ? AND bookmark_id = ?').run(body.content.trim(), params.commentId, params.id);
	} else if (typeof body?.pinned === 'boolean') {
		db.prepare('UPDATE library_bookmark_comments SET pinned = ? WHERE id = ? AND bookmark_id = ?').run(body.pinned ? 1 : 0, params.commentId, params.id);
	} else return json({ error: 'Invalid comment.' }, { status: 400 });
	const comment = db.prepare('SELECT * FROM library_bookmark_comments WHERE id = ? AND bookmark_id = ?').get(params.commentId, params.id);
	return comment ? json({ comment }) : json({ error: 'Comment not found.' }, { status: 404 });
}

export function DELETE({ params }) {
	const result = getDb().prepare('DELETE FROM library_bookmark_comments WHERE id = ? AND bookmark_id = ?').run(params.commentId, params.id);
	return result.changes ? json({ ok: true }) : json({ error: 'Comment not found.' }, { status: 404 });
}
