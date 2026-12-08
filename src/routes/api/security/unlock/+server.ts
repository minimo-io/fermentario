import { json } from '@sveltejs/kit';
import { verifyScreenLockPassword } from '$lib/server/screen-lock';

const WINDOW_MS = 5 * 60_000;
const MAX_FAILURES = 10;

/** The unlock endpoint is the only place a guess can be tested, so it throttles
 *  in process. A restart clears the counter; the scrypt cost remains. */
let windowStart = 0;
let failures = 0;

function throttled(): boolean {
	const now = Date.now();
	if (now - windowStart > WINDOW_MS) {
		windowStart = now;
		failures = 0;
	}
	return failures >= MAX_FAILURES;
}

export async function POST({ request }) {
	if (throttled()) {
		return json(
			{ error: 'Too many attempts. Wait five minutes and try again.' },
			{ status: 429, headers: { 'retry-after': '300' } }
		);
	}
	const input = await request.json().catch(() => null);
	const password = input && typeof input === 'object' ? (input as { password?: unknown }).password : null;
	if (await verifyScreenLockPassword(password)) {
		failures = 0;
		return json({ ok: true });
	}
	failures += 1;
	return json({ error: 'The password is not correct.' }, { status: 401 });
}
