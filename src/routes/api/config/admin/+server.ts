import { json } from '@sveltejs/kit';
import { getAdminConfig, getNote, setAdminConfig } from '$lib/server/db';

export async function GET() {
	return json({ adminConfig: getAdminConfig() });
}

export async function PATCH({ request }) {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'invalid JSON' }, { status: 400 });
	}
	if (!body || typeof body !== 'object') {
		return json({ error: 'invalid body' }, { status: 400 });
	}
	const input = body as { motto?: unknown; mantraNoteId?: unknown };
	if (input.motto !== undefined && typeof input.motto !== 'string') {
		return json({ error: 'motto must be a string' }, { status: 400 });
	}
	if (input.mantraNoteId !== undefined && input.mantraNoteId !== null && typeof input.mantraNoteId !== 'string') {
		return json({ error: 'mantraNoteId must be a string or null' }, { status: 400 });
	}
	if (input.mantraNoteId) {
		const note = getNote(String(input.mantraNoteId));
		if (!note) return json({ error: 'Mantra note not found' }, { status: 404 });
	}
	return json({ adminConfig: setAdminConfig({
		...(typeof input.motto === 'string' ? { motto: input.motto } : {}),
		...(input.mantraNoteId !== undefined ? { mantraNoteId: input.mantraNoteId as string | null } : {})
	}) });
}
