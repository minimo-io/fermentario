import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/journal-store';

export async function PATCH({ params, request }) {
	const body = await request.json().catch(() => null);
	const db = getDb();
	if (body?.metadata && typeof body.metadata === 'object') {
		const metadata = body.metadata;
		if (typeof metadata.url !== 'string') return json({ error: 'Expected the bookmark URL.' }, { status: 400 });
		const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
		let favicon = '';
		try {
			const icon = new URL(text(metadata.favicon, 2048));
			if (['http:', 'https:'].includes(icon.protocol) && !icon.username && !icon.password) favicon = icon.href;
		} catch { /* No usable icon. */ }
		const result = db.prepare(`UPDATE library_bookmarks SET
			title = CASE WHEN title = '' THEN ? ELSE title END,
			description = CASE WHEN description = '' THEN ? ELSE description END,
			favicon = CASE WHEN favicon = '' THEN ? ELSE favicon END
			WHERE id = ? AND url = ?`).run(text(metadata.title, 500), text(metadata.description, 2000), favicon, params.id, metadata.url);
		if (!result.changes) return json({ error: 'Bookmark not found or URL changed.' }, { status: 404 });
		return json({ ok: true });
	}
	if (typeof body?.read !== 'boolean') return json({ error: 'Expected a read status.' }, { status: 400 });
	if (!db.prepare('UPDATE library_bookmarks SET is_read = ? WHERE id = ?').run(body.read ? 1 : 0, params.id).changes)
		return json({ error: 'Bookmark not found.' }, { status: 404 });
	return json({ ok: true });
}

export function DELETE({ params }) {
	const db = getDb();
	if (!db.prepare('DELETE FROM library_bookmarks WHERE id = ?').run(params.id).changes)
		return json({ error: 'Bookmark not found.' }, { status: 404 });
	return json({ ok: true });
}
