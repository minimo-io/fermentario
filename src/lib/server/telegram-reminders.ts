import { getDb } from './journal-store';

const SERVICE = 'telegram';
const CHECK_MS = 60_000;
let checking = false;

type ReminderConfig = {
	enabled: number;
	send_time: string;
	timezone: string;
	last_sent_day: string;
};

function currentDayAndMinute(timezone: string): { day: string; minute: number } {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: timezone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).formatToParts(new Date());
	const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
	return {
		day: `${get('year')}-${get('month')}-${get('day')}`,
		minute: Number(get('hour')) * 60 + Number(get('minute'))
	};
}

export async function sendTelegramMessage(token: string, chatId: string, text: string): Promise<void> {
	const testBase = process.env.FERMENTARIO_TEST_OFFLINE === '1'
		? process.env.FERMENTARIO_TELEGRAM_API_BASE
		: undefined;
	const base = testBase ?? 'https://api.telegram.org';
	const response = await fetch(`${base.replace(/\/+$/, '')}/bot${token}/sendMessage`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ chat_id: chatId, text }),
		signal: AbortSignal.timeout(10_000)
	});
	const result = await response.json().catch(() => null) as { ok?: boolean; description?: string } | null;
	if (!response.ok || !result?.ok) {
		throw new Error(result?.description || `Telegram returned HTTP ${response.status}.`);
	}
}

async function checkPendingReadings(): Promise<void> {
	if (checking) return;
	checking = true;
	try {
		const db = getDb();
		const config = db.prepare(
			'SELECT enabled, send_time, timezone, last_sent_day FROM telegram_reminder_config WHERE id = 1'
		).get() as ReminderConfig | undefined;
		if (!config?.enabled) return;

		const credentials = db.prepare(
			'SELECT token, secret FROM api_credentials WHERE service = ?'
		).get(SERVICE) as { token: string; secret: string } | undefined;
		if (!credentials) return;

		const now = currentDayAndMinute(config.timezone);
		if (now.day === config.last_sent_day) return;
		const [hour, minute] = config.send_time.split(':').map(Number);
		if (now.minute < hour * 60 + minute) return;

		const rows = db.prepare(
			'SELECT title FROM library_bookmarks WHERE is_read = 0 ORDER BY created_at DESC LIMIT 10'
		).all() as { title: string }[];
		const count = Number(db.prepare('SELECT COUNT(*) AS count FROM library_bookmarks WHERE is_read = 0')
			.get<{ count: number }>()?.count ?? 0);
		if (count > 0) {
			const titles = rows.map((row) => `• ${row.title || 'Untitled bookmark'}`).join('\n');
			const extra = count > rows.length ? `\n…and ${count - rows.length} more.` : '';
			await sendTelegramMessage(
				credentials.token,
				credentials.secret,
				`📚 You have ${count} pending reading${count === 1 ? '' : 's'}:\n${titles}${extra}\n\nOpen fermentario → Library to continue.`
			);
		}
		db.prepare('UPDATE telegram_reminder_config SET last_sent_day = ? WHERE id = 1').run(now.day);
	} catch (error) {
		// Missing journals are normal during first-run. Telegram or DB errors
		// are retried on the next minute without logging credentials.
		if (!(error instanceof Error && /No journal is active yet/.test(error.message))) {
			console.error('[telegram-reminders] check failed:', error instanceof Error ? error.message : error);
		}
	} finally {
		checking = false;
	}
}

export function startTelegramReminderScheduler(): void {
	const timer = setInterval(() => void checkPendingReadings(), CHECK_MS);
	timer.unref?.();
	void checkPendingReadings();
}
