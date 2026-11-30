import { chmodSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { getActiveJournalInfo, getJournalFileName } from './journal-store';

export const MAX_VAULT_BYTES = 64 * 1024 * 1024;
const KDBX_SIGNATURE = [0x03, 0xd9, 0xa2, 0x9a, 0x67, 0xfb, 0x4b, 0xb5];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type StoredVault = { id: string; name: string; size: number; updatedAt: number };

function vaultDirectory(): string {
	const journal = getActiveJournalInfo();
	const database = getJournalFileName();
	if (!database || !journal) throw new Error('No journal is loaded.');
	const directory = resolve(dirname(database), 'vaults');
	mkdirSync(directory, { recursive: true, mode: 0o700 });
	try { chmodSync(directory, 0o700); } catch {}
	return directory;
}

function paths(id: string) {
	if (!UUID.test(id)) return null;
	const directory = vaultDirectory();
	return { data: resolve(directory, `${id}.kdbx`), metadata: resolve(directory, `${id}.json`) };
}

function cleanName(name: string): string {
	const base = name.replace(/\\/g, '/').split('/').pop()?.replace(/\.kdbx$/i, '') ?? '';
	const safe = base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
	return safe || 'KeePass database';
}

export function listStoredVaults(): { journalId: string; vaults: StoredVault[] } {
	const journalId = getActiveJournalInfo()?.id;
	const directory = vaultDirectory();
	const vaults = readdirSync(directory)
		.filter((name) => UUID.test(name.replace(/\.json$/, '')) && name.endsWith('.json'))
		.flatMap((name): StoredVault[] => {
			const id = name.slice(0, -5);
			const file = resolve(directory, `${id}.kdbx`);
			try {
				const metadata = JSON.parse(readFileSync(resolve(directory, name), 'utf8')) as { name?: unknown };
				const info = statSync(file);
				if (!info.isFile()) return [];
				return [{ id, name: typeof metadata.name === 'string' ? metadata.name : 'KeePass database', size: info.size, updatedAt: info.mtimeMs }];
			} catch { return []; }
		})
		.sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
	if (!journalId) throw new Error('No journal is loaded.');
	return { journalId, vaults };
}

export function saveVault(name: string, bytes: Uint8Array, id: string = randomUUID()): StoredVault {
	if (bytes.length < 8 || !KDBX_SIGNATURE.every((value, index) => bytes[index] === value)) {
		throw new Error('This file does not have a valid KDBX signature.');
	}
	if (bytes.length > MAX_VAULT_BYTES) throw new Error('Vault files must be 64 MB or smaller.');
	const target = paths(id);
	if (!target) throw new Error('Invalid vault id.');
	const stamp = randomUUID();
	const dataTemp = `${target.data}.${stamp}.tmp`;
	const metadataTemp = `${target.metadata}.${stamp}.tmp`;
	try {
		writeFileSync(dataTemp, bytes, { mode: 0o600, flag: 'wx' });
		writeFileSync(metadataTemp, JSON.stringify({ name: cleanName(name) }), { mode: 0o600, flag: 'wx' });
		chmodSync(dataTemp, 0o600);
		chmodSync(metadataTemp, 0o600);
		renameSync(dataTemp, target.data);
		renameSync(metadataTemp, target.metadata);
		const info = statSync(target.data);
		return { id, name: cleanName(name), size: info.size, updatedAt: info.mtimeMs };
	} finally {
		rmSync(dataTemp, { force: true });
		rmSync(metadataTemp, { force: true });
	}
}

export function readVault(id: string): { name: string; bytes: Uint8Array } | null {
	const target = paths(id);
	if (!target) return null;
	try {
		const metadata = JSON.parse(readFileSync(target.metadata, 'utf8')) as { name?: unknown };
		const bytes = readFileSync(target.data);
		if (bytes.length > MAX_VAULT_BYTES) return null;
		return { name: typeof metadata.name === 'string' ? metadata.name : 'KeePass database', bytes: new Uint8Array(bytes) };
	} catch { return null; }
}

export function deleteVault(id: string): boolean {
	const target = paths(id);
	if (!target) return false;
	const existed = (() => { try { return statSync(target.data).isFile(); } catch { return false; } })();
	rmSync(target.data, { force: true });
	rmSync(target.metadata, { force: true });
	return existed;
}
