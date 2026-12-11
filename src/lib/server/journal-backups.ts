import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	statSync
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { SqlDb } from '../platform/sqlite.ts';
import {
	BACKUP_LIST_LIMIT,
	BACKUP_RETENTION_MAX,
	BACKUP_RETENTION_MIN,
	DEFAULT_DATABASE_BACKUP_SETTINGS,
	parseDatabaseBackupSettings,
	type DatabaseBackup,
	type DatabaseBackupKind,
	type DatabaseBackupSettings
} from '../database-backups.ts';
import { DATA_DIR, getMeta, setMeta } from './journal-registry.ts';

const BACKUPS_DIR = resolve(DATA_DIR, 'backups');
const JOURNAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SETTINGS_KEY = (id: string) => `database_backups:${id}:settings`;
const LAST_AUTOMATIC_KEY = (id: string) => `database_backups:${id}:last_automatic`;
const RESTORED_BACKUPS_KEY = (id: string) => `database_backups:${id}:restored`;

function directoryFor(journalId: string): string {
	if (!JOURNAL_ID.test(journalId)) throw new Error('Invalid journal ID.');
	const directory = resolve(BACKUPS_DIR, journalId);
	mkdirSync(directory, { recursive: true, mode: 0o700 });
	chmodSync(BACKUPS_DIR, 0o700);
	chmodSync(directory, 0o700);
	return directory;
}

function sqlString(value: string): string {
	return `'${value.replace(/'/g, "''")}'`;
}

function kindFromName(name: string): DatabaseBackupKind {
	if (name.includes('-automatic-')) return 'automatic';
	if (name.includes('-manual-')) return 'manual';
	if (name.includes('-legacy-') || name === 'pre-migration-v0.db') return 'legacy';
	return 'migration';
}

function listAll(directory: string): DatabaseBackup[] {
	return readdirSync(directory, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith('.db'))
		.flatMap((entry): DatabaseBackup[] => {
			try {
				const path = resolve(directory, entry.name);
				const stat = statSync(path);
				if (!stat.isFile()) return [];
				chmodSync(path, 0o600);
				return [{
					name: entry.name,
					createdAt: Math.trunc(stat.mtimeMs),
					sizeBytes: stat.size,
					kind: kindFromName(entry.name)
				}];
			} catch {
				return [];
			}
		})
		.sort((a, b) => b.createdAt - a.createdAt || b.name.localeCompare(a.name));
}

function restoredBackupNames(journalId: string, existingNames?: Set<string>): Set<string> {
	const key = RESTORED_BACKUPS_KEY(journalId);
	const raw = getMeta(key);
	if (!raw) return new Set();
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return new Set();
		const names = new Set(
			parsed.filter(
				(value): value is string =>
					typeof value === 'string' &&
					/^[a-zA-Z0-9._-]+\.db$/.test(value) &&
					(!existingNames || existingNames.has(value))
			)
		);
		if (names.size !== parsed.length) setMeta(key, JSON.stringify([...names]));
		return names;
	} catch {
		setMeta(key, '[]');
		return new Set();
	}
}

export function getDatabaseBackupSettings(journalId: string): DatabaseBackupSettings {
	const raw = getMeta(SETTINGS_KEY(journalId));
	if (!raw) return { ...DEFAULT_DATABASE_BACKUP_SETTINGS };
	try {
		return parseDatabaseBackupSettings(JSON.parse(raw)) ?? { ...DEFAULT_DATABASE_BACKUP_SETTINGS };
	} catch {
		return { ...DEFAULT_DATABASE_BACKUP_SETTINGS };
	}
}

export function setDatabaseBackupSettings(
	journalId: string,
	settings: DatabaseBackupSettings
): DatabaseBackupSettings {
	const validated = parseDatabaseBackupSettings(settings);
	if (!validated) throw new Error('Invalid backup settings.');
	setMeta(SETTINGS_KEY(journalId), JSON.stringify(validated));
	pruneDatabaseBackups(journalId, validated.retentionCount);
	return validated;
}

export function getLastAutomaticBackupAt(journalId: string): number {
	const at = Number(getMeta(LAST_AUTOMATIC_KEY(journalId)));
	return Number.isFinite(at) && at > 0 ? at : 0;
}

export function setLastAutomaticBackupAt(journalId: string, at = Date.now()): void {
	setMeta(LAST_AUTOMATIC_KEY(journalId), String(Math.trunc(at)));
}

export function listDatabaseBackups(
	journalId: string,
	limit = BACKUP_LIST_LIMIT
): DatabaseBackup[] {
	const safeLimit = Math.max(1, Math.min(BACKUP_LIST_LIMIT, Math.trunc(limit)));
	const all = listAll(directoryFor(journalId));
	const restoredNames = restoredBackupNames(journalId, new Set(all.map((backup) => backup.name)));
	return all
		.slice(0, safeLimit)
		.map((backup) => ({ ...backup, usedOnceToRestore: restoredNames.has(backup.name) }));
}

/** Record that an existing backup restored its own journal. */
export function markDatabaseBackupUsedOnceToRestore(journalId: string, name: string): void {
	if (!findDatabaseBackup(journalId, name)) throw new Error('Backup not found.');
	const restoredNames = restoredBackupNames(journalId);
	restoredNames.add(name);
	setMeta(RESTORED_BACKUPS_KEY(journalId), JSON.stringify([...restoredNames]));
}

export function pruneDatabaseBackups(
	journalId: string,
	retentionCount = getDatabaseBackupSettings(journalId).retentionCount
): void {
	const limit = Math.max(
		BACKUP_RETENTION_MIN,
		Math.min(BACKUP_RETENTION_MAX, Math.trunc(retentionCount))
	);
	const directory = directoryFor(journalId);
	for (const backup of listAll(directory).slice(limit)) {
		rmSync(resolve(directory, backup.name), { force: true });
	}
	const existingNames = new Set(listAll(directory).map((backup) => backup.name));
	restoredBackupNames(journalId, existingNames);
}

export function createDatabaseBackup(
	journalId: string,
	db: SqlDb,
	kind: DatabaseBackupKind,
	detail = ''
): DatabaseBackup {
	const directory = directoryFor(journalId);
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const suffix = detail && /^[a-zA-Z0-9-]+$/.test(detail) ? `-${detail}` : '';
	const name = `${stamp}${suffix}-${kind}-${randomUUID().slice(0, 8)}.db`;
	const path = resolve(directory, name);
	db.exec(`VACUUM INTO ${sqlString(path)}`);
	chmodSync(path, 0o600);
	pruneDatabaseBackups(journalId);
	const backup = listAll(directory).find((entry) => entry.name === name);
	if (!backup) throw new Error('The database backup could not be verified.');
	return backup;
}

/** Return only a name that exists in this journal's backup directory. */
export function findDatabaseBackup(
	journalId: string,
	name: string
): { path: string; backup: DatabaseBackup } | null {
	if (!/^[a-zA-Z0-9._-]+\.db$/.test(name)) return null;
	const directory = directoryFor(journalId);
	const backup = listAll(directory).find((entry) => entry.name === name);
	if (!backup) return null;
	const path = resolve(directory, name);
	if (!existsSync(path)) return null;
	return { path, backup };
}
