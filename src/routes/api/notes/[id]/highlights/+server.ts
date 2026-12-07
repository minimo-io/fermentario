import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/journal-store';
import { getNote } from '$lib/server/db';

export function GET({ params }) {
	if (!getNote(params.id)) return json({ error: 'Note not found.' }, { status: 404 });
	const highlights = getDb().prepare(
		'SELECT id, note_id, quote, prefix, suffix, created_at FROM note_highlights WHERE note_id = ? ORDER BY created_at'
	).all(params.id);
	return json({ highlights });
}

export async function POST({ params, request }) {
	if (!getNote(params.id)) return json({ error: 'Note not found.' }, { status: 404 });
	const body = await request.json().catch(() => null);
	const quote = typeof body?.quote === 'string' ? body.quote : '';
	if (!quote.trim() || quote.length > 1500) return json({ error: 'Select up to 1,500 characters to highlight.' }, { status: 400 });
	const prefix = typeof body?.prefix === 'string' ? body.prefix.slice(-64) : '';
	const suffix = typeof body?.suffix === 'string' ? body.suffix.slice(0, 64) : '';
	const id = crypto.randomUUID();
	getDb().prepare(
		'INSERT INTO note_highlights (id, note_id, quote, prefix, suffix, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(id, params.id, quote, prefix, suffix, Date.now());
	return json({ highlight: { id, note_id: params.id, quote, prefix, suffix } }, { status: 201 });
}
