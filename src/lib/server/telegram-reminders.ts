import { getDb } from './journal-store';

const SERVICE = 'telegram';
const CHECK_MS = 60_000;
/** The running app URL linked from reminder messages. The dev server is the
 *  only runtime, so the default is its Tailscale address; override with
 *  FERMENTARIO_PUBLIC_URL when the address changes. */
const APP_URL = (process.env.FERMENTARIO_PUBLIC_URL ?? 'http://100.77.206.41:4173').replace(/\/+$/, '');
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

export async function sendTelegramMessage(token: string, chatId: string, text: string, parseMode?: string): Promise<void> {
	const testBase = process.env.FERMENTARIO_TEST_OFFLINE === '1'
		? process.env.FERMENTARIO_TELEGRAM_API_BASE
		: undefined;
	const base = testBase ?? 'https://api.telegram.org';
	const response = await fetch(`${base.replace(/\/+$/, '')}/bot${token}/sendMessage`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ chat_id: chatId, text, ...(parseMode ? { parse_mode: parseMode } : {}) }),
		signal: AbortSignal.timeout(10_000)
	});
	const result = await response.json().catch(() => null) as { ok?: boolean; description?: string } | null;
	if (!response.ok || !result?.ok) {
		throw new Error(result?.description || `Telegram returned HTTP ${response.status}.`);
	}
}

function escHtml(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escAttr(text: string): string {
	return escHtml(text).replace(/"/g, '&quot;');
}

/** The daily pending-readings message as Telegram HTML: each title links to
 *  its bookmark URL, and the footer links to the running Library. */
function pendingReadingsMessage(db: ReturnType<typeof getDb>): string | null {
	const rows = db.prepare(
		'SELECT title, url FROM library_bookmarks WHERE is_read = 0 ORDER BY created_at DESC LIMIT 10'
	).all() as { title: string; url: string }[];
	const count = Number(db.prepare('SELECT COUNT(*) AS count FROM library_bookmarks WHERE is_read = 0')
		.get<{ count: number }>()?.count ?? 0);
	if (count === 0) return null;
	const bullets = rows.map((row) => {
		const title = escHtml(row.title || 'Untitled bookmark');
		const label = row.url ? `<a href="${escAttr(row.url)}">${title}</a>` : title;
		return `• ${label}`;
	});
	const extra = count > rows.length ? `\n…and ${count - rows.length} more.` : '';
	return `📚 You have ${count} pending reading${count === 1 ? '' : 's'}:\n${bullets.join('\n')}${extra}\n\nOpen the Library: <a href="${APP_URL}/tools/library">${APP_URL}/tools/library</a>`;
}

async function deliverPendingReadings(db: ReturnType<typeof getDb>): Promise<boolean> {
	const credentials = db.prepare(
		'SELECT token, secret FROM api_credentials WHERE service = ?'
	).get(SERVICE) as { token: string; secret: string } | undefined;
	if (!credentials) return false;
	const text = pendingReadingsMessage(db);
	if (!text) return false;
	await sendTelegramMessage(credentials.token, credentials.secret, text, 'HTML');
	return true;
}

/** Send the pending-readings message now, ignoring the daily schedule. */
export async function sendPendingReadingsNow(): Promise<boolean> {
	return deliverPendingReadings(getDb());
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

		await deliverPendingReadings(db);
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
	// Dev reloads re-import this module. Replace the old interval so the tick
	// runs this copy of the code, not a stale closure from the old module.
	const scope = globalThis as Record<string, unknown>;
	const previous = scope['__fermentarioTelegramSchedulerTimer'] as ReturnType<typeof setInterval> | undefined;
	if (previous) clearInterval(previous);
	const timer = setInterval(() => void checkPendingReadings(), CHECK_MS);
	timer.unref?.();
	scope['__fermentarioTelegramSchedulerTimer'] = timer;
	void checkPendingReadings();
}
