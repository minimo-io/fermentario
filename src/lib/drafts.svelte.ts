import { browser } from '$app/environment';
import {
	draftKey,
	deviceId,
	listLocalDrafts,
	readLocalDraft,
	removeLocalDraft,
	sameValues,
	writeLocalDraft,
	type DraftKind,
	type DraftValues,
	type LocalDraft,
	type ServerDraft
} from './draft-storage';

const SYNC_DEBOUNCE_MS = 700;

export type DraftOpen = {
	/** Values to load into the editor, or null when there is no draft. */
	values: DraftValues | null;
	/** The saved item no longer matches the snapshot the draft started from. */
	savedChanged: boolean;
	/** A draft from another device has the same item and a newer version. */
	conflict: ServerDraft | null;
};

/**
 * One shared draft registry for the whole admin shell.
 *
 * Local storage is the fast, always-available copy. The server row makes the
 * draft recoverable on another device. Both are keyed by journal, kind and
 * item id; the server row carries a version, so a competing write is a `409`
 * instead of a silent overwrite.
 */
class DraftStore {
	journalId = $state('');
	all = $state<Record<string, LocalDraft>>({});
	conflicts = $state<Record<string, ServerDraft>>({});
	/** Items whose draft is not on the journal yet: debounce, upload or
	 *  retry. The pill shows a loader while this is true. */
	syncingKeys = $state<Record<string, true>>({});

	#startedFor = '';
	#device = '';
	#timers = new Map<string, ReturnType<typeof setTimeout>>();
	#pending = new Set<string>();
	#remote = new Map<string, string>();
	#chains = new Map<string, Promise<void>>();

	/** Called once from the admin shell, before any child renders. */
	start(journalId: string): void {
		if (!browser || !journalId || this.#startedFor === journalId) return;
		this.#startedFor = journalId;
		this.journalId = journalId;
		this.#device = deviceId();
		for (const timer of this.#timers.values()) clearTimeout(timer);
		this.#timers.clear();
		this.#pending.clear();
		this.syncingKeys = {};
		this.#remote.clear();
		this.#chains.clear();
		const loaded: Record<string, LocalDraft> = {};
		for (const ref of listLocalDrafts(journalId)) {
			const draft = readLocalDraft(journalId, ref.kind, ref.itemId);
			if (draft) loaded[draftKey(ref.kind, ref.itemId)] = draft;
		}
		this.all = loaded;
		this.conflicts = {};
		window.removeEventListener('online', this.#onOnline);
		window.addEventListener('online', this.#onOnline);
		void this.#pull();
	}

	has(kind: DraftKind, itemId: string): boolean {
		return Boolean(this.all[draftKey(kind, itemId)]);
	}

	get(kind: DraftKind, itemId: string): LocalDraft | null {
		return this.all[draftKey(kind, itemId)] ?? null;
	}

	conflict(kind: DraftKind, itemId: string): ServerDraft | null {
		return this.conflicts[draftKey(kind, itemId)] ?? null;
	}

	/** True while the item's draft still waits for the journal copy. */
	syncing(kind: DraftKind, itemId: string): boolean {
		return Boolean(this.syncingKeys[draftKey(kind, itemId)]);
	}

	/** Inspect an item before editing it. Reads synchronously. */
	open(kind: DraftKind, itemId: string, base: DraftValues): DraftOpen {
		const key = draftKey(kind, itemId);
		const draft = this.all[key] ?? null;
		return {
			values: draft?.values ?? null,
			savedChanged: draft ? !sameValues(draft.base, base) : false,
			conflict: this.conflicts[key] ?? null
		};
	}

	/** Keep the local copy and replace the competing server draft. */
	keepLocal(kind: DraftKind, itemId: string): void {
		const key = draftKey(kind, itemId);
		const remote = this.conflicts[key];
		const draft = this.all[key];
		if (!remote || !draft) return;
		this.#remote.set(key, remote.version);
		const updated: LocalDraft = { ...draft, remoteVersion: remote.version, changedAt: Date.now() };
		const stored = this.#persistLocal(updated);
		this.all = { ...this.all, [key]: stored };
		this.#clearConflict(key);
		this.#markPending(key);
		this.#schedule(key, 0);
	}

	/** Adopt the other device's draft. Returns its values for the editor. */
	useRemote(kind: DraftKind, itemId: string): DraftValues | null {
		const key = draftKey(kind, itemId);
		const remote = this.conflicts[key];
		if (!remote) return null;
		const adopted: LocalDraft = {
			journalId: this.journalId,
			kind,
			itemId,
			base: remote.base ?? {},
			values: remote.values ?? {},
			remoteVersion: remote.version,
			changedAt: remote.updatedAt
		};
		this.all = { ...this.all, [key]: this.#persistLocal(adopted) };
		this.#remote.set(key, remote.version);
		this.#clearConflict(key);
		this.#settlePending(key);
		return adopted.values;
	}

	/** Store an edit and schedule the server copy. */
	write(kind: DraftKind, itemId: string, base: DraftValues, values: DraftValues): void {
		if (!browser || !this.journalId) return;
		const key = draftKey(kind, itemId);
		const previous = this.all[key];
		const draft: LocalDraft = {
			journalId: this.journalId,
			kind,
			itemId,
			base,
			values,
			remoteVersion: previous?.remoteVersion ?? this.#remote.get(key) ?? null,
			changedAt: Date.now()
		};
		this.all = { ...this.all, [key]: this.#persistLocal(draft) };
		this.#markPending(key);
		this.#schedule(key);
	}

	/** Forget a draft locally and on the server. Call after a successful save
	 *  or when the item is gone. */
	clear(kind: DraftKind, itemId: string): void {
		if (!browser || !this.journalId) return;
		const key = draftKey(kind, itemId);
		const draft = this.all[key];
		removeLocalDraft(this.journalId, kind, itemId);
		const next = { ...this.all };
		delete next[key];
		this.all = next;
		this.#clearConflict(key);
		this.#settlePending(key);
		const timer = this.#timers.get(key);
		if (timer) {
			clearTimeout(timer);
			this.#timers.delete(key);
		}
		const version = this.#remote.get(key) ?? draft?.remoteVersion ?? null;
		this.#remote.delete(key);
		// A PUT may still be in flight. Delete after it settles, using the
		// version it produced, so the save cannot leave a stale row behind.
		const previous = this.#chains.get(key) ?? Promise.resolve();
		const deletion = previous.then(
			() => this.#deleteRemote(kind, itemId, this.#remote.get(key) ?? version),
			() => this.#deleteRemote(kind, itemId, this.#remote.get(key) ?? version)
		);
		this.#chains.set(key, deletion);
	}

	#persistLocal(draft: LocalDraft): LocalDraft {
		try {
			writeLocalDraft(draft);
			return draft;
		} catch {
			// A cover photo can exceed the storage quota. Keep the text.
			if ('cover' in draft.values) {
				const rest = { ...draft.values };
				delete rest.cover;
				const smaller: LocalDraft = { ...draft, values: rest };
				try {
					writeLocalDraft(smaller);
					return smaller;
				} catch {
					// Fall through: keep it for this session only.
				}
			}
			return draft;
		}
	}

	#markPending(key: string): void {
		this.#pending.add(key);
		if (!this.syncingKeys[key]) this.syncingKeys = { ...this.syncingKeys, [key]: true };
	}

	#settlePending(key: string): void {
		this.#pending.delete(key);
		if (!this.syncingKeys[key]) return;
		const next = { ...this.syncingKeys };
		delete next[key];
		this.syncingKeys = next;
	}

	#clearConflict(key: string): void {
		if (!this.conflicts[key]) return;
		const next = { ...this.conflicts };
		delete next[key];
		this.conflicts = next;
	}

	#schedule(key: string, delay = SYNC_DEBOUNCE_MS): void {
		const timer = this.#timers.get(key);
		if (timer) clearTimeout(timer);
		this.#timers.set(
			key,
			setTimeout(() => {
				this.#timers.delete(key);
				void this.#flush(key);
			}, delay)
		);
	}

	#onOnline = (): void => {
		for (const key of [...this.#pending]) void this.#flush(key);
	};

	/** Serialize writes per item so two PUTs cannot overtake each other. */
	#flush(key: string): Promise<void> {
		const previous = this.#chains.get(key) ?? Promise.resolve();
		const next = previous.then(() => this.#writeRemote(key), () => this.#writeRemote(key));
		this.#chains.set(key, next);
		return next;
	}

	async #writeRemote(key: string): Promise<void> {
		const draft = this.all[key];
		if (!draft) return;
		if (this.conflicts[key]) {
			// The user must choose a version before this uploads.
			this.#settlePending(key);
			return;
		}
		if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
		const sentAt = draft.changedAt;
		const expectedVersion = this.#remote.get(key) ?? draft.remoteVersion;
		try {
			const response = await fetch('/api/drafts', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					journalId: this.journalId,
					kind: draft.kind,
					itemId: draft.itemId,
					base: draft.base,
					values: draft.values,
					expectedVersion,
					device: this.#device
				})
			});
			if (response.status === 409) {
				const remote = (await response.json().catch(() => null)) as ServerDraft | null;
				if (remote?.version) {
					this.conflicts = { ...this.conflicts, [key]: remote };
					this.#settlePending(key);
					return;
				}
				// The row vanished (the item was saved or the draft deleted).
				// Recreate it from this browser with no expected version.
				this.#remote.delete(key);
				const current = this.all[key];
				if (current) {
					this.all = { ...this.all, [key]: { ...current, remoteVersion: null } };
					this.#schedule(key, 0);
				}
				return;
			}
			if (!response.ok) return;
			const data = (await response.json()) as { version?: string };
			if (!data.version) return;
			this.#remote.set(key, data.version);
			const current = this.all[key];
			if (!current) return;
			const stored = this.#persistLocal({ ...current, remoteVersion: data.version });
			this.all = { ...this.all, [key]: stored };
			if (stored.changedAt !== sentAt) this.#schedule(key);
			else this.#settlePending(key);
		} catch {
			// Offline or the server is down. The local copy is the source of
			// truth and the `online` event retries it.
		}
	}

	async #deleteRemote(kind: DraftKind, itemId: string, version: string | null): Promise<void> {
		const body = { journalId: this.journalId, kind, itemId, expectedVersion: version };
		const headers = { 'content-type': 'application/json' };
		try {
			let response = await fetch('/api/drafts', { method: 'DELETE', headers, body: JSON.stringify(body) });
			if (response.status === 409) {
				// The item was just saved or deleted: the stale draft is
				// obsolete, so remove the newest row instead of asking.
				response = await fetch('/api/drafts', {
					method: 'DELETE',
					headers,
					body: JSON.stringify({ ...body, expectedVersion: null })
				});
			}
		} catch {
			// The local draft is already gone.
		}
		this.#remote.delete(draftKey(kind, itemId));
	}

	/** Merge the journal's drafts into the local set. */
	async #pull(): Promise<void> {
		try {
			const response = await fetch('/api/drafts');
			if (!response.ok) return;
			const data = (await response.json()) as { journalId?: string; drafts?: ServerDraft[] };
			if (data.journalId !== this.journalId || !Array.isArray(data.drafts)) return;
			const next = { ...this.all };
			const conflicts = { ...this.conflicts };
			for (const remote of data.drafts) {
				if (!remote || typeof remote.itemId !== 'string') continue;
				if (remote.kind !== 'note' && remote.kind !== 'principle' && remote.kind !== 'task') continue;
				const key = draftKey(remote.kind, remote.itemId);
				const local = next[key];
				if (!local) {
					const adopted: LocalDraft = {
						journalId: this.journalId,
						kind: remote.kind,
						itemId: remote.itemId,
						base: remote.base ?? {},
						values: remote.values ?? {},
						remoteVersion: remote.version,
						changedAt: remote.updatedAt
					};
					next[key] = this.#persistLocal(adopted);
					this.#remote.set(key, remote.version);
					continue;
				}
				if (local.remoteVersion === remote.version) {
					this.#remote.set(key, remote.version);
					continue;
				}
				if (remote.device && remote.device === this.#device) {
					// This browser continued offline: push the local edit.
					this.#markPending(key);
					this.#schedule(key);
					continue;
				}
				conflicts[key] = remote;
				this.#settlePending(key);
			}
			this.all = next;
			this.conflicts = conflicts;
		} catch {
			// The local drafts still work; the next load retries.
		}
	}
}

export const drafts = new DraftStore();
