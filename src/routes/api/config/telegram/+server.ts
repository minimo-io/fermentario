import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/journal-store';
import { deleteApiCredential, getApiCredentialStatus, setApiCredential } from '$lib/server/db';

type ReminderRow = { enabled: number; send_time: string; timezone: string; updated_at: number };

function responseBody() {
	const db = getDb();
	const row = db.prepare(
		'SELECT enabled, send_time, timezone, updated_at FROM telegram_reminder_config WHERE id = 1'
	).get() as ReminderRow;
	return {
		configured: getApiCredentialStatus('telegram').configured,
		enabled: row.enabled === 1,
		sendTime: row.send_time,
		timezone: row.timezone,
		updatedAt: row.updated_at
	};
}

export function GET() {
	return json(responseBody());
}

export async function PUT({ request }) {
	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') return json({ error: 'Invalid settings.' }, { status: 400 });
	const sendTime = String(body.sendTime ?? '');
	if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(sendTime)) {
		return json({ error: 'Enter a valid reminder time.' }, { status: 400 });
	}
	const timezone = String(body.timezone ?? '').trim().slice(0, 80);
	try {
		new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date());
	} catch {
		return json({ error: 'Enter a valid time zone.' }, { status: 400 });
	}
	const db = getDb();
	const previous = db.prepare('SELECT token, secret FROM api_credentials WHERE service = ?')
		.get('telegram') as { token: string; secret: string } | undefined;
	const token = String(body.botToken ?? '').trim() || previous?.token || '';
	const chatId = String(body.chatId ?? '').trim() || previous?.secret || '';
	const enabled = body.enabled === true;
	if ((token || chatId) && (!token || !chatId)) {
		return json({ error: 'Add both the bot token and chat ID.' }, { status: 400 });
	}
	if (enabled && (!token || !chatId)) {
		return json({ error: 'Add the bot token and chat ID before enabling reminders.' }, { status: 400 });
	}
	if (token && chatId && !setApiCredential('telegram', token, chatId)) {
		return json({ error: 'Could not save Telegram credentials.' }, { status: 400 });
	}
	db.prepare(
		'UPDATE telegram_reminder_config SET enabled = ?, send_time = ?, timezone = ?, updated_at = ? WHERE id = 1'
	).run(enabled ? 1 : 0, sendTime, timezone, Date.now());
	return json(responseBody());
}

export function DELETE() {
	deleteApiCredential('telegram');
	const db = getDb();
	db.prepare('UPDATE telegram_reminder_config SET enabled = 0, updated_at = ? WHERE id = 1').run(Date.now());
	return json(responseBody());
}
