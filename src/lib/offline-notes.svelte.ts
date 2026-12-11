import type { Note, NoteComment } from '$lib/types';

const DB_NAME = 'fermentario-offline-notes';
const DB_VERSION = 1;
const STORE = 'records';
const ACTIVE_JOURNAL_KEY = 'ferm:offline-notes-journal';
const COMMENT_REFRESH_MS = 24 * 60 * 60 * 1000;

export type OfflineNoteGroups = {
	slogan: string[];
	mantra: string[];
	featured: string[];
	recent: string[];
};

type CachedNote = {
	key: string;
	kind: 'note';
	journalId: string;
	id: string;
	note: Note;
	comments: NoteComment[];
	savedAt: number;
	commentsSavedAt: number;
};

type CachedPack = {
	key: string;
	kind: 'pack';
	journalId: string;
	groups: OfflineNoteGroups;
	noteIds: string[];
	savedAt: number;
	incomplete: boolean;
};

type OfflineRecord = CachedNote | CachedPack;
type CommentCopy = Pick<NoteComment, 'id' | 'created_at' | 'note_id' | 'content'> & { pinned?: boolean };

export type OfflinePackSummary = {
	groups: OfflineNoteGroups;
	availableGroups: OfflineNoteGroups;
	savedAt: number;
	totalSelected: number;
	totalAvailable: number;
	incomplete: boolean;
};

function noteKey(journalId: string, id: string): string {
	return `note:${journalId}:${id}`;
}

function packKey(journalId: string): string {
	return `pack:${journalId}`;
}

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onupgradeneeded = () => {
			if (!request.result.objectStoreNames.contains(STORE)) {
				request.result.createObjectStore(STORE, { keyPath: 'key' });
			}
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

function getRequest<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function getRecord<T extends OfflineRecord>(key: string): Promise<T | undefined> {
	const db = await openDb();
	try {
		return await getRequest(db.transaction(STORE, 'readonly').objectStore(STORE).get(key)) as T | undefined;
	} finally {
		db.close();
	}
}

async function getJournalRecords(journalId: string): Promise<OfflineRecord[]> {
	const db = await openDb();
	try {
		const all = await getRequest(db.transaction(STORE, 'readonly').objectStore(STORE).getAll()) as OfflineRecord[];
		return all.filter((record) => record.journalId === journalId);
	} finally {
		db.close();
	}
}

async function writeRecords(records: OfflineRecord[], removeKeys: string[] = []): Promise<void> {
	const db = await openDb();
	try {
		await new Promise<void>((resolve, reject) => {
			const transaction = db.transaction(STORE, 'readwrite');
			const store = transaction.objectStore(STORE);
			for (const record of records) store.put(record);
			for (const key of removeKeys) store.delete(key);
			transaction.oncomplete = () => resolve();
			transaction.onerror = () => reject(transaction.error);
			transaction.onabort = () => reject(transaction.error ?? new Error('Offline notes could not be saved.'));
		});
	} finally {
		db.close();
	}
}

function uniqueIds(groups: OfflineNoteGroups): string[] {
	return [...new Set([...groups.slogan, ...groups.mantra, ...groups.featured, ...groups.recent])];
}

function noteList(notes: Note[]): Note[] {
	return Array.isArray(notes) ? notes.filter((note): note is Note => !!note && typeof note.id === 'string') : [];
}

async function mapLimit<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			while (next < items.length) {
				const index = next++;
				await work(items[index]);
			}
		})
	);
}

async function fetchNotes(url: string): Promise<Note[]> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`Could not sync notes (${response.status}).`);
	const data = (await response.json()) as { notes?: Note[] };
	return noteList(data.notes ?? []);
}

class OfflineNotesStore {
	summary = $state<OfflinePackSummary | null>(null);
	syncing = $state(false);
	private journalId = '';
	private sloganIds: string[] = [];
	private mantraId: string | null = null;
	private pendingSync = new Map<string, Promise<void>>();

	get activeJournalId(): string {
		return this.journalId;
	}

	async initialize(): Promise<void> {
		if (typeof window === 'undefined') return;
		try {
			this.journalId = localStorage.getItem(ACTIVE_JOURNAL_KEY) ?? '';
		} catch {
			this.journalId = '';
		}
		await this.loadSummary();
	}

	async activate(journalId: string, sloganIds: string[], mantraId: string | null): Promise<void> {
		if (!journalId || typeof window === 'undefined') return;
		this.journalId = journalId;
		this.sloganIds = [...new Set(sloganIds.filter(Boolean))];
		this.mantraId = mantraId;
		try {
			localStorage.setItem(ACTIVE_JOURNAL_KEY, journalId);
		} catch {
			// IndexedDB remains scoped by journal even when localStorage is blocked.
		}
		await this.loadSummary();
	}

	private async loadSummary(journalId = this.journalId): Promise<void> {
		if (!journalId || typeof indexedDB === 'undefined') {
			if (journalId === this.journalId) this.summary = null;
			return;
		}
		try {
			const pack = await getRecord<CachedPack>(packKey(journalId));
			if (!pack || pack.kind !== 'pack' || pack.journalId !== journalId) {
				if (journalId === this.journalId) this.summary = null;
				return;
			}
			const records = await getJournalRecords(journalId);
			const available = new Set(
				records.filter((record): record is CachedNote => record.kind === 'note').map((record) => record.id)
			);
			const summary: OfflinePackSummary = {
				groups: pack.groups,
				availableGroups: {
					slogan: pack.groups.slogan.filter((id) => available.has(id)),
					mantra: pack.groups.mantra.filter((id) => available.has(id)),
					featured: pack.groups.featured.filter((id) => available.has(id)),
					recent: pack.groups.recent.filter((id) => available.has(id))
				},
				savedAt: pack.savedAt,
				totalSelected: pack.noteIds.length,
				totalAvailable: pack.noteIds.filter((id) => available.has(id)).length,
				incomplete: pack.incomplete
			};
			if (journalId === this.journalId) this.summary = summary;
		} catch {
			if (journalId === this.journalId) this.summary = null;
		}
	}

	async sync(featuredNotes?: Note[]): Promise<void> {
		if (typeof window === 'undefined' || !this.journalId || !navigator.onLine) return;
		const journalId = this.journalId;
		const existing = this.pendingSync.get(journalId);
		if (existing) return existing;
		const sloganIds = [...this.sloganIds];
		const mantraId = this.mantraId;
		this.syncing = true;
		const pending = this.runSync(journalId, sloganIds, mantraId, featuredNotes).finally(() => {
			if (this.pendingSync.get(journalId) === pending) this.pendingSync.delete(journalId);
			this.syncing = this.pendingSync.size > 0;
		});
		this.pendingSync.set(journalId, pending);
		return pending;
	}

	private async runSync(
		journalId: string,
		sloganIds: string[],
		mantraId: string | null,
		featuredNotes?: Note[]
	): Promise<void> {
		try {
			const [featured, recent, previousRecords] = await Promise.all([
				featuredNotes
					? Promise.resolve(noteList(featuredNotes).slice(0, 100))
					: fetchNotes('/api/notes?limit=100&featured=only&includeHighlights=1'),
				fetchNotes('/api/notes?limit=10&featured=exclude&includeHighlights=1'),
				getJournalRecords(journalId)
			]);

			const previousById = new Map(
				previousRecords.filter((record): record is CachedNote => record.kind === 'note').map((record) => [record.id, record])
			);
			const noteById = new Map<string, Note>();
			for (const note of [...featured, ...recent]) noteById.set(note.id, note);

			const groups: OfflineNoteGroups = {
				slogan: sloganIds,
				mantra: mantraId ? [mantraId] : [],
				featured: featured.map((note) => note.id),
				recent: recent.map((note) => note.id)
			};
			const requestedIds = uniqueIds(groups);
			const missingLinkedIds = [...new Set([...groups.slogan, ...groups.mantra])]
				.filter((id) => !noteById.has(id));
			let incomplete = false;
			const removedIds = new Set<string>();

			await mapLimit(missingLinkedIds, 4, async (id) => {
				try {
					const response = await fetch(`/api/notes/${encodeURIComponent(id)}`);
					if (response.status === 404) {
						removedIds.add(id);
						return;
					}
					if (!response.ok) {
						incomplete = true;
						return;
					}
					const data = (await response.json()) as { note?: Note };
					if (data.note?.id) noteById.set(data.note.id, data.note);
					else incomplete = true;
				} catch {
					incomplete = true;
				}
			});

			const now = Date.now();
			const noteRecords: CachedNote[] = [];
			await mapLimit(requestedIds, 4, async (id) => {
				if (removedIds.has(id)) return;
				const note = noteById.get(id);
				const previous = previousById.get(id);
				if (!note && !previous) {
					incomplete = true;
					return;
				}
				let comments = previous?.comments ?? [];
				let commentsSavedAt = previous?.commentsSavedAt ?? 0;
				if (!previous || now - commentsSavedAt > COMMENT_REFRESH_MS) {
					try {
						const response = await fetch(`/api/notes/${encodeURIComponent(id)}/comments`);
						if (response.ok) {
							const data = (await response.json()) as { comments?: NoteComment[] };
							comments = Array.isArray(data.comments) ? data.comments : [];
							commentsSavedAt = now;
						} else if (!previous || !commentsSavedAt) {
							incomplete = true;
						}
					} catch {
						if (!previous || !commentsSavedAt) incomplete = true;
					}
				}
				noteRecords.push({
					key: noteKey(journalId, id),
					kind: 'note',
					journalId,
					id,
					note: note ?? previous!.note,
					comments,
					savedAt: now,
					commentsSavedAt
				});
			});

			const finalGroups = {
				...groups,
				slogan: groups.slogan.filter((id) => !removedIds.has(id)),
				mantra: groups.mantra.filter((id) => !removedIds.has(id))
			};
			const finalIds = uniqueIds(finalGroups);
			const noteRecordIds = new Set(noteRecords.map((record) => record.id));
			const pack: CachedPack = {
				key: packKey(journalId),
				kind: 'pack',
				journalId,
				groups: finalGroups,
				noteIds: finalIds,
				savedAt: now,
				incomplete: incomplete || finalIds.some((id) => !noteRecordIds.has(id))
			};
			const staleKeys = previousRecords
				.filter((record): record is CachedNote => record.kind === 'note' && !finalIds.includes(record.id))
				.map((record) => record.key);
			for (const id of removedIds) staleKeys.push(noteKey(journalId, id));
			await writeRecords([pack, ...noteRecords], [...new Set(staleKeys)]);
			if (navigator.storage?.persist) void navigator.storage.persist().catch(() => false);
			await this.loadSummary(journalId);
		} catch {
			// Keep the last good pack. Offline sync never blocks the app.
			await this.loadSummary(journalId);
		}
	}

	async getNotes(group: 'featured' | 'recent', journalId = this.journalId): Promise<Note[]> {
		if (!journalId || typeof indexedDB === 'undefined') return [];
		try {
			const pack = await getRecord<CachedPack>(packKey(journalId));
			if (!pack || pack.kind !== 'pack') return [];
			const ids = pack.groups[group];
			const records = await Promise.all(ids.map((id) => getRecord<CachedNote>(noteKey(journalId, id))));
			const byId = new Map(
				records
					.filter((record): record is CachedNote => record?.kind === 'note' && record.journalId === journalId)
					.map((record) => [record.id, record.note])
			);
			return ids.map((id) => byId.get(id)).filter((note): note is Note => !!note);
		} catch {
			return [];
		}
	}

	async getPackSummary(journalId = this.journalId): Promise<OfflinePackSummary | null> {
		if (!journalId || typeof indexedDB === 'undefined') return null;
		if (journalId === this.journalId && this.summary) return this.summary;
		try {
			const pack = await getRecord<CachedPack>(packKey(journalId));
			if (!pack || pack.kind !== 'pack' || pack.journalId !== journalId) return null;
			const records = await getJournalRecords(journalId);
			const available = new Set(
				records.filter((record): record is CachedNote => record.kind === 'note').map((record) => record.id)
			);
			return {
				groups: pack.groups,
				availableGroups: {
					slogan: pack.groups.slogan.filter((id) => available.has(id)),
					mantra: pack.groups.mantra.filter((id) => available.has(id)),
					featured: pack.groups.featured.filter((id) => available.has(id)),
					recent: pack.groups.recent.filter((id) => available.has(id))
				},
				savedAt: pack.savedAt,
				totalSelected: pack.noteIds.length,
				totalAvailable: pack.noteIds.filter((id) => available.has(id)).length,
				incomplete: pack.incomplete
			};
		} catch {
			return null;
		}
	}

	async getNote(id: string, journalId = this.journalId): Promise<{ note: Note; comments: NoteComment[]; savedAt: number } | null> {
		if (!journalId || typeof indexedDB === 'undefined') return null;
		try {
			const record = await getRecord<CachedNote>(noteKey(journalId, id));
			if (!record || record.kind !== 'note' || record.journalId !== journalId) return null;
			return { note: record.note, comments: record.comments, savedAt: record.savedAt };
		} catch {
			return null;
		}
	}

	async saveCopy(note: Note, comments?: NoteComment[], journalId = this.journalId): Promise<void> {
		if (!journalId || typeof indexedDB === 'undefined') return;
		try {
			const previous = await getRecord<CachedNote>(noteKey(journalId, note.id));
			await writeRecords([{
				key: noteKey(journalId, note.id),
				kind: 'note',
				journalId,
				id: note.id,
				note,
				comments: comments ?? previous?.comments ?? [],
				savedAt: Date.now(),
				commentsSavedAt: comments ? Date.now() : previous?.commentsSavedAt ?? 0
			}]);
			await this.loadSummary(journalId);
		} catch {
			// Storage failures must not block online note reading.
		}
	}

	async addComment(noteId: string, comment: CommentCopy): Promise<void> {
		const saved = { ...comment, pinned: comment.pinned ?? false } as NoteComment;
		await this.updateComments(noteId, (comments) => [saved, ...comments.filter((item) => item.id !== saved.id)]);
	}

	async editComment(noteId: string, comment: CommentCopy): Promise<void> {
		const saved = { ...comment, pinned: comment.pinned ?? false } as NoteComment;
		await this.updateComments(noteId, (comments) => comments.map((item) => item.id === saved.id ? saved : item));
	}

	async deleteComment(noteId: string, commentId: string): Promise<void> {
		await this.updateComments(noteId, (comments) => comments.filter((item) => item.id !== commentId));
	}

	private async updateComments(noteId: string, update: (comments: NoteComment[]) => NoteComment[]): Promise<void> {
		if (!this.journalId || typeof indexedDB === 'undefined') return;
		try {
			const previous = await getRecord<CachedNote>(noteKey(this.journalId, noteId));
			if (!previous || previous.kind !== 'note') return;
			const comments = update(previous.comments);
			await writeRecords([{
				...previous,
				note: { ...previous.note, commentCount: comments.length },
				comments,
				commentsSavedAt: Date.now()
			}]);
		} catch {
			// Keep the visible comment action successful if local storage is full.
		}
	}

	async removeNote(id: string): Promise<void> {
		const journalId = this.journalId;
		if (!journalId || typeof indexedDB === 'undefined') return;
		try {
			const pack = await getRecord<CachedPack>(packKey(journalId));
			const updates: OfflineRecord[] = [];
			if (pack?.kind === 'pack') {
				const groups: OfflineNoteGroups = {
					slogan: pack.groups.slogan.filter((item) => item !== id),
					mantra: pack.groups.mantra.filter((item) => item !== id),
					featured: pack.groups.featured.filter((item) => item !== id),
					recent: pack.groups.recent.filter((item) => item !== id)
				};
				updates.push({
					...pack,
					groups,
					noteIds: uniqueIds(groups),
					savedAt: Date.now()
				});
			}
			await writeRecords(updates, [noteKey(journalId, id)]);
			await this.loadSummary(journalId);
			const inFlight = this.pendingSync.get(journalId);
			if (inFlight) await inFlight;
			if (this.journalId === journalId) await this.sync();
		} catch {
			// The server delete must not depend on local cache cleanup.
		}
	}

	async refreshPack(): Promise<void> {
		const journalId = this.journalId;
		if (!journalId) return;
		const inFlight = this.pendingSync.get(journalId);
		if (inFlight) await inFlight;
		if (this.journalId === journalId) await this.sync();
	}
}

export const offlineNotes = new OfflineNotesStore();
