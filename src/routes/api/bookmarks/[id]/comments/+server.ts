import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/journal-store';

export function GET({ params }) {
	return json({ comments: getDb().prepare('SELECT * FROM library_bookmark_comments WHERE bookmark_id = ? ORDER BY pinned DESC, created_at DESC').all(params.id) });
}

export async function POST({ params, request }) {
	const body = await request.json().catch(() => null);
	const content = typeof body?.content === 'string' ? body.content.trim() : '';
	if (!content) return json({ error: 'Enter a comment.' }, { status: 400 });
	const db = getDb();
	if (!db.prepare('SELECT id FROM library_bookmarks WHERE id = ?').get(params.id)) return json({ error: 'Bookmark not found.' }, { status: 404 });
	const id = crypto.randomUUID();
	db.prepare('INSERT INTO library_bookmark_comments (id, bookmark_id, content, created_at) VALUES (?, ?, ?, ?)').run(id, params.id, content, Date.now());
	return json({ comment: db.prepare('SELECT * FROM library_bookmark_comments WHERE id = ?').get(id) }, { status: 201 });
}
