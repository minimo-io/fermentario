import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/journal-store';

export function DELETE({ params }) {
	const result = getDb().prepare('DELETE FROM note_highlights WHERE id = ? AND note_id = ?')
		.run(params.highlightId, params.id);
	if (!result.changes) return json({ error: 'Highlight not found.' }, { status: 404 });
	return json({ ok: true });
}
