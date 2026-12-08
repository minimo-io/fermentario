import { json } from '@sveltejs/kit';
import { clearScreenLockPassword, setScreenLockPassword } from '$lib/server/screen-lock';

/** Both handlers take the plain password once, hash it and discard it. */

async function body(request: Request): Promise<Record<string, unknown> | null> {
	const parsed = await request.json().catch(() => null);
	return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
}

export async function POST({ request }) {
	const input = await body(request);
	if (!input) return json({ error: 'Invalid password request.' }, { status: 400 });
	const result = await setScreenLockPassword(input['password'], input['current']);
	if (!result.ok) return json({ error: result.error }, { status: 400 });
	return json(result.status);
}

export async function DELETE({ request }) {
	const input = await body(request);
	if (!input) return json({ error: 'Invalid password request.' }, { status: 400 });
	const result = await clearScreenLockPassword(input['current']);
	if (!result.ok) return json({ error: result.error }, { status: 400 });
	return json(result.status);
}
