import type { StoredVault } from '$lib/vault.svelte';

const DB_NAME = 'fermentario-vault-cache';
const DB_VERSION = 1;
const STORE = 'records';

type CachedList = { key: string; kind: 'list'; journalId: string; vaults: StoredVault[]; savedAt: number };
type CachedFile = { key: string; kind: 'file'; journalId: string; vaultId: string; name: string; updatedAt: number; bytes: ArrayBuffer };

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onupgradeneeded = () => {
			if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'key' });
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

function keyForFile(journalId: string, vaultId: string): string {
	return `file:${journalId}:${vaultId}`;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const db = await openDb();
	try {
		const transaction = db.transaction(STORE, mode);
		return await requestResult(action(transaction.objectStore(STORE)));
	} finally {
		db.close();
	}
}

export async function cacheVaultList(journalId: string, vaults: StoredVault[]): Promise<void> {
	await run('readwrite', (store) => store.put({
		key: `list:${journalId}`,
		kind: 'list',
		journalId,
		vaults,
		savedAt: Date.now()
	} satisfies CachedList));
}

export async function getCachedVaultList(journalId: string): Promise<StoredVault[] | null> {
	const record = await run('readonly', (store) => store.get(`list:${journalId}`)) as CachedList | undefined;
	return record?.kind === 'list' ? record.vaults : null;
}

export async function getMostRecentCachedVaultList(): Promise<{ journalId: string; vaults: StoredVault[] } | null> {
	const db = await openDb();
	try {
		const records = await requestResult(db.transaction(STORE, 'readonly').objectStore(STORE).getAll()) as Array<CachedList | CachedFile>;
		const latest = records
			.filter((record): record is CachedList => record.kind === 'list')
			.sort((a, b) => b.savedAt - a.savedAt)[0];
		return latest ? { journalId: latest.journalId, vaults: latest.vaults } : null;
	} finally {
		db.close();
	}
}

export async function cacheVaultFile(
	journalId: string,
	vault: StoredVault,
	bytes: ArrayBuffer
): Promise<boolean> {
	try {
		await run('readwrite', (store) => store.put({
			key: keyForFile(journalId, vault.id),
			kind: 'file',
			journalId,
			vaultId: vault.id,
			name: vault.name,
			updatedAt: vault.updatedAt,
			bytes
		} satisfies CachedFile));
		if (navigator.storage?.persist) void navigator.storage.persist().catch(() => false);
		return true;
	} catch {
		return false;
	}
}

export async function getCachedVaultFile(
	journalId: string,
	vaultId: string
): Promise<CachedFile | null> {
	const record = await run('readonly', (store) => store.get(keyForFile(journalId, vaultId))) as CachedFile | undefined;
	return record?.kind === 'file' ? record : null;
}

export async function deleteCachedVault(journalId: string, vaultId: string): Promise<void> {
	await run('readwrite', (store) => store.delete(keyForFile(journalId, vaultId)));
}

export async function isVaultCached(journalId: string, vaultId: string): Promise<boolean> {
	return !!(await getCachedVaultFile(journalId, vaultId));
}
