/** The browser remembers only the last opened note for each of 64 queries.
 *  Entries contain no note text and never go to the journal database. */
export const SEARCH_MEMORY_LIMIT = 64;
const MAX_QUERY_LENGTH = 80;
const MAX_NOTE_ID_LENGTH = 80;
const MAX_STORAGE_LENGTH = 16_384;

export type SearchMemoryEntry = { query: string; noteId: string };

export function normalizeSearchMemoryQuery(query: string): string {
	return query.trim().slice(0, MAX_QUERY_LENGTH).toLowerCase();
}

export function parseSearchMemory(raw: string | null): SearchMemoryEntry[] {
	if (!raw || raw.length > MAX_STORAGE_LENGTH) return [];
	try {
		const stored: unknown = JSON.parse(raw);
		if (!Array.isArray(stored)) return [];
		const entries: SearchMemoryEntry[] = [];
		const seen = new Set<string>();
		for (const value of stored) {
			if (!value || typeof value !== 'object') continue;
			const record = value as Record<string, unknown>;
			const query = typeof record.query === 'string' ? normalizeSearchMemoryQuery(record.query) : '';
			const noteId = typeof record.noteId === 'string' ? record.noteId.trim() : '';
			if (query.length < 2 || !noteId || noteId.length > MAX_NOTE_ID_LENGTH || seen.has(query)) continue;
			seen.add(query);
			entries.push({ query, noteId });
			if (entries.length === SEARCH_MEMORY_LIMIT) break;
		}
		return entries;
	} catch {
		return [];
	}
}

export function rememberSearchHit(
	memory: readonly SearchMemoryEntry[],
	query: string,
	noteId: string
): SearchMemoryEntry[] {
	const normalized = normalizeSearchMemoryQuery(query);
	const id = noteId.trim();
	if (normalized.length < 2 || !id || id.length > MAX_NOTE_ID_LENGTH) return [...memory];
	return [
		{ query: normalized, noteId: id },
		...memory.filter((entry) => entry.query !== normalized)
	].slice(0, SEARCH_MEMORY_LIMIT);
}

/** Move a previously opened note to the front without changing other hits. */
export function prioritizeRememberedNote<T extends { kind: string; id: string }>(
	hits: T[],
	query: string,
	memory: readonly SearchMemoryEntry[]
): T[] {
	const normalized = normalizeSearchMemoryQuery(query);
	const preferred = memory.find((entry) => entry.query === normalized);
	if (!preferred) return hits;
	const index = hits.findIndex((hit) => hit.kind === 'note' && hit.id === preferred.noteId);
	if (index <= 0) return hits;
	return [hits[index], ...hits.slice(0, index), ...hits.slice(index + 1)];
}
