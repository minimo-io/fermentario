/** Browser-side draft storage. Keys include the journal to prevent drafts
 * from one journal being offered when another one is active. */
export type DraftKind = 'note' | 'principle' | 'task';

export type DraftValues = Record<string, unknown>;

export interface LocalDraft {
	journalId: string;
	kind: DraftKind;
	itemId: string;
	/** Snapshot of the saved item when the edit began. A different snapshot
	 *  means the saved item changed elsewhere. */
	base: DraftValues;
	values: DraftValues;
	/** Version of the server draft this edit follows, if any. */
	remoteVersion: string | null;
	changedAt: number;
}

/** A draft as returned by `/api/drafts`. */
export interface ServerDraft {
	kind: DraftKind;
	itemId: string;
	base: DraftValues;
	values: DraftValues;
	version: string;
	updatedAt: number;
	/** Random id of the browser that wrote it, when known. */
	device?: string;
}

const PREFIX = 'ferm:draft:v1:';
const DEVICE_KEY = 'ferm:device:v1';

export function draftKey(kind: DraftKind, itemId: string): string {
	return `${kind}:${itemId}`;
}

/** A new task has no item id yet. Its draft lives under this synthetic id,
 *  one per destination group, so every device shares the same draft. */
export function newTaskDraftId(groupId: string): string {
	return `new:${groupId}`;
}

function storageKey(journalId: string, kind: DraftKind, itemId: string): string {
	return `${PREFIX}${encodeURIComponent(journalId)}:${kind}:${encodeURIComponent(itemId)}`;
}

/** JSON with sorted object keys, so two equal snapshots compare equal even
 *  when they were built in a different order. */
export function stableJson(value: unknown): string {
	if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
	if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
	const record = value as Record<string, unknown>;
	return `{${Object.keys(record)
		.sort()
		.map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
		.join(',')}}`;
}

export function sameValues(a: unknown, b: unknown): boolean {
	return stableJson(a) === stableJson(b);
}

/** Throws on storage failure so callers can warn rather than silently claim
 * that an edit is protected. */
export function writeLocalDraft(draft: LocalDraft): void {
	localStorage.setItem(storageKey(draft.journalId, draft.kind, draft.itemId), JSON.stringify(draft));
}

export function readLocalDraft(journalId: string, kind: DraftKind, itemId: string): LocalDraft | null {
	let raw: string | null = null;
	try {
		raw = localStorage.getItem(storageKey(journalId, kind, itemId));
	} catch {
		return null;
	}
	if (!raw) return null;
	try {
		const draft = JSON.parse(raw) as LocalDraft;
		if (
			draft.journalId !== journalId ||
			draft.kind !== kind ||
			draft.itemId !== itemId ||
			!draft.base ||
			typeof draft.base !== 'object' ||
			!draft.values ||
			typeof draft.values !== 'object' ||
			typeof draft.changedAt !== 'number'
		)
			return null;
		return draft;
	} catch {
		return null;
	}
}

/** Every draft stored for one journal. Used once when the admin shell mounts. */
export function listLocalDrafts(journalId: string): { kind: DraftKind; itemId: string }[] {
	const prefix = `${PREFIX}${encodeURIComponent(journalId)}:`;
	const found: { kind: DraftKind; itemId: string }[] = [];
	try {
		for (let i = 0; i < localStorage.length; i += 1) {
			const key = localStorage.key(i);
			if (!key?.startsWith(prefix)) continue;
			const rest = key.slice(prefix.length);
			const split = rest.indexOf(':');
			if (split < 0) continue;
			const kind = rest.slice(0, split) as DraftKind;
			if (kind !== 'note' && kind !== 'principle' && kind !== 'task') continue;
			try {
				found.push({ kind, itemId: decodeURIComponent(rest.slice(split + 1)) });
			} catch {
				// A malformed key is not a draft.
			}
		}
	} catch {
		// Blocked storage: the app still works without drafts.
	}
	return found;
}

export function removeLocalDraft(journalId: string, kind: DraftKind, itemId: string): void {
	try {
		localStorage.removeItem(storageKey(journalId, kind, itemId));
	} catch {
		// Nothing else to do.
	}
}

/** Stable per-browser id, so a draft written here while offline is not
 *  mistaken for another device's edit. */
export function deviceId(): string {
	try {
		const existing = localStorage.getItem(DEVICE_KEY);
		if (existing) return existing;
		const id = crypto.randomUUID();
		localStorage.setItem(DEVICE_KEY, id);
		return id;
	} catch {
		return 'unknown-device';
	}
}
