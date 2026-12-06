import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/journal-store';

export function GET() {
	const db = getDb();
	return json({ bookmarks: db.prepare(`SELECT *, (SELECT COUNT(*) FROM library_bookmark_comments c
		WHERE c.bookmark_id = b.id) AS comment_count FROM library_bookmarks b
		ORDER BY is_read ASC, created_at DESC`).all() });
}

export async function POST({ request }) {
	const body = await request.json().catch(() => null);
	let url: URL;
	try { url = new URL(String(body?.url ?? '')); } catch { return json({ error: 'Enter a valid URL.' }, { status: 400 }); }
	if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
		return json({ error: 'Enter an HTTP or HTTPS URL without credentials.' }, { status: 400 });
	const id = crypto.randomUUID();
	const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
	const favicon = text(body?.favicon, 2048);
	let safeIcon = '';
	try {
		const icon = new URL(favicon);
		if (['http:', 'https:'].includes(icon.protocol) && !icon.username && !icon.password) safeIcon = icon.href;
	} catch { /* no icon */ }
	const db = getDb();
	db.prepare('INSERT INTO library_bookmarks (id, url, title, description, favicon, created_at) VALUES (?, ?, ?, ?, ?, ?)')
		.run(id, url.href, text(body?.title, 500), text(body?.description, 2000), safeIcon, Date.now());
	return json({ bookmark: db.prepare('SELECT *, 0 AS comment_count FROM library_bookmarks WHERE id = ?').get(id) }, { status: 201 });
}
