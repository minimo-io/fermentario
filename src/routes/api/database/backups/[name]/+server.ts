import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { json } from '@sveltejs/kit';
import { findDatabaseBackup } from '$lib/server/journal-backups';
import { getActiveJournalInfo } from '$lib/server/journal-store';

/** Download one listed backup by its generated filename. */
export async function GET({ params }) {
	try {
		const journal = getActiveJournalInfo();
		if (!journal) return json({ error: 'No active journal.' }, { status: 409 });
		const found = findDatabaseBackup(journal.id, params.name);
		if (!found) return json({ error: 'Backup not found.' }, { status: 404 });
		return new Response(Readable.toWeb(createReadStream(found.path)) as ReadableStream, {
			headers: {
				'content-type': 'application/vnd.sqlite3',
				'content-disposition': `attachment; filename="${found.backup.name}"`,
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff'
			}
		});
	} catch {
		return json({ error: 'Database backups are unavailable.' }, { status: 503 });
	}
}
