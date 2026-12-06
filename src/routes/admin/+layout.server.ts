import { getAdminConfig } from '$lib/server/db';
import { getActiveJournalInfo } from '$lib/server/journal-store';

/** The reminder and the active journal id are server-loaded so the shell can
 *  start draft recovery on the first paint. */
export function load() {
	return {
		adminConfig: getAdminConfig(),
		journalId: getActiveJournalInfo()?.id ?? ''
	};
}
