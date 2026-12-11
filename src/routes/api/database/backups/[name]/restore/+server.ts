import { json } from '@sveltejs/kit';
import { emitJournalChange } from '$lib/server/journal-events';
import { getActiveJournalInfo } from '$lib/server/journal-store';
import {
	findDatabaseBackup,
	markDatabaseBackupUsedOnceToRestore
} from '$lib/server/journal-backups';
import { getDb } from '$lib/server/db';
import {
	closeUpload,
	copyUploadIntoTarget,
	openAndValidateDatabaseBackup,
	type RestoreUpload
} from '$lib/server/restore';

/** Restore a listed backup that belongs to the active journal. */
export async function POST({ params }) {
	let journal;
	let found;
	try {
		journal = getActiveJournalInfo();
		if (!journal) return json({ error: 'No active journal.' }, { status: 409 });
		found = findDatabaseBackup(journal.id, params.name);
		if (!found) return json({ error: 'Backup not found.' }, { status: 404 });
	} catch {
		return json({ error: 'Database backups are unavailable.' }, { status: 503 });
	}

	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (data: unknown) => {
				controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
			};
			let upload: RestoreUpload | null = null;
			try {
				send({ phase: 'validating' });
				upload = openAndValidateDatabaseBackup(found.path);
				const counts = copyUploadIntoTarget(getDb(), upload, send);
				const warnings: string[] = [];
				try {
					markDatabaseBackupUsedOnceToRestore(journal.id, found.backup.name);
				} catch (err) {
					console.error('Journal restored, but its backup-use marker could not be saved:', err);
					warnings.push('The journal was restored, but the backup-use marker could not be saved.');
				}
				try {
					emitJournalChange(journal.id);
				} catch (err) {
					console.error('Journal restored, but the change event could not be sent:', err);
					warnings.push('The journal was restored, but other open views may need a refresh.');
				}
				send({ phase: 'finishing' });
				send({ done: true, counts, ...(warnings.length ? { warning: warnings.join(' ') } : {}) });
			} catch (err) {
				try {
					send({ error: (err as Error)?.message ?? 'Restore failed.' });
				} catch {
					// The client is gone.
				}
			} finally {
				if (upload) await closeUpload(upload);
				try {
					controller.close();
				} catch {
					// Already closed or cancelled.
				}
			}
		}
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-cache',
			'x-accel-buffering': 'no'
		}
	});
}
