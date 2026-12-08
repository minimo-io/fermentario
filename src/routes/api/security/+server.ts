import { json } from '@sveltejs/kit';
import { getScreenLockStatus } from '$lib/server/screen-lock';

/** Whether this journal has a screen password. Never returns the hash. */
export function GET() {
	return json(getScreenLockStatus());
}
