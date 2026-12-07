import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/journal-store';
import { sendTelegramMessage } from '$lib/server/telegram-reminders';

export async function POST() {
	const db = getDb();
	const credentials = db.prepare('SELECT token, secret FROM api_credentials WHERE service = ?')
		.get('telegram') as { token: string; secret: string } | undefined;
	if (!credentials) return json({ error: 'Save a bot token and chat ID first.' }, { status: 400 });
	try {
		await sendTelegramMessage(credentials.token, credentials.secret, '✅ Telegram notifications are connected to fermentario.');
		return json({ ok: true });
	} catch (error) {
		return json({ error: error instanceof Error ? error.message : 'Telegram test failed.' }, { status: 502 });
	}
}
