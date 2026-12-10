import { json } from '@sveltejs/kit';
import { parseDatabaseBackupSettings } from '$lib/database-backups';
import { getDb } from '$lib/server/db';
import {
	createDatabaseBackup,
	getDatabaseBackupSettings,
	getLastAutomaticBackupAt,
	listDatabaseBackups,
	setDatabaseBackupSettings
} from '$lib/server/journal-backups';
import { getActiveJournalInfo, wakeAutomaticBackupScheduler } from '$lib/server/journal-store';

function noJournal() {
	return json({ error: 'No active journal.' }, { status: 409, headers: { 'cache-control': 'no-store' } });
}

function unavailable() {
	return json(
		{ error: 'Database backups are unavailable.' },
		{ status: 503, headers: { 'cache-control': 'no-store' } }
	);
}

function backupState(journalId: string) {
	return {
		settings: getDatabaseBackupSettings(journalId),
		lastAutomaticBackupAt: getLastAutomaticBackupAt(journalId),
		backups: listDatabaseBackups(journalId)
	};
}

/** Read safe backup metadata and the active journal's backup settings. */
export async function GET() {
	try {
		const journal = getActiveJournalInfo();
		if (!journal) return noJournal();
		return json(backupState(journal.id), { headers: { 'cache-control': 'no-store' } });
	} catch {
		return unavailable();
	}
}

/** Save the complete backup settings object and apply retention immediately. */
export async function PATCH({ request }) {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Invalid JSON.' }, { status: 400 });
	}
	const settings = parseDatabaseBackupSettings(body);
	if (!settings) {
		return json(
			{ error: 'Use enabled, intervalDays (1 or 7), and retentionCount (1–20).' },
			{ status: 400 }
		);
	}

	try {
		const journal = getActiveJournalInfo();
		if (!journal) return noJournal();
		setDatabaseBackupSettings(journal.id, settings);
		wakeAutomaticBackupScheduler();
		return json(backupState(journal.id), { headers: { 'cache-control': 'no-store' } });
	} catch {
		return unavailable();
	}
}

/** Create a protected SQLite snapshot now. */
export async function POST() {
	try {
		const journal = getActiveJournalInfo();
		if (!journal) return noJournal();
		const backup = createDatabaseBackup(journal.id, getDb(), 'manual');
		return json({ ...backupState(journal.id), created: backup }, {
			status: 201,
			headers: { 'cache-control': 'no-store' }
		});
	} catch {
		return unavailable();
	}
}
