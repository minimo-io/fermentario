import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import test from 'node:test';
import {
	automaticBackupIsDue,
	parseDatabaseBackupSettings,
	DEFAULT_DATABASE_BACKUP_SETTINGS
} from '../src/lib/database-backups.ts';

test('backup settings reject unsafe values and use conservative defaults', () => {
	assert.deepEqual(DEFAULT_DATABASE_BACKUP_SETTINGS, {
		enabled: false,
		intervalDays: 1,
		retentionCount: 5
	});
	assert.deepEqual(
		parseDatabaseBackupSettings({ enabled: true, intervalDays: 7, retentionCount: 20 }),
		{ enabled: true, intervalDays: 7, retentionCount: 20 }
	);
	assert.equal(parseDatabaseBackupSettings({ enabled: true, intervalDays: 2, retentionCount: 5 }), null);
	assert.equal(parseDatabaseBackupSettings({ enabled: false, intervalDays: 1, retentionCount: 0 }), null);
	assert.equal(parseDatabaseBackupSettings({ enabled: false, intervalDays: 1, retentionCount: 21 }), null);
	assert.equal(parseDatabaseBackupSettings({ enabled: 'yes', intervalDays: 1, retentionCount: 5 }), null);
});

test('automatic backup cadence uses the saved success time', () => {
	const day = 24 * 60 * 60 * 1000;
	assert.equal(automaticBackupIsDue(0, 1, 1), true);
	assert.equal(automaticBackupIsDue(1_000, 1_000 + day - 1, 1), false);
	assert.equal(automaticBackupIsDue(1_000, 1_000 + day, 1), true);
	assert.equal(automaticBackupIsDue(1_000, 1_000 + 6 * day, 7), false);
	assert.equal(automaticBackupIsDue(1_000, 1_000 + 7 * day, 7), true);
});

test('snapshots are private, valid, listed newest-first, and pruned to retention', async (t) => {
	const previousDataDir = process.env['FERMENTARIO_DATA_DIR'];
	const dataDir = mkdtempSync(join(tmpdir(), 'fermentario-backups-'));
	process.env['FERMENTARIO_DATA_DIR'] = dataDir;

	const [
		{
			createDatabaseBackup,
			findDatabaseBackup,
			getDatabaseBackupSettings,
			listDatabaseBackups,
			markDatabaseBackupUsedOnceToRestore,
			setDatabaseBackupSettings,
			getLastAutomaticBackupAt,
			setLastAutomaticBackupAt
		},
		{ closeRegistry },
		{ createNodeDb }
	] = await Promise.all([
		import('../src/lib/server/journal-backups.ts'),
		import('../src/lib/server/journal-registry.ts'),
		import('../src/lib/server/node-db.ts')
	]);
	const journalId = randomUUID();
	const journalDir = resolve(dataDir, 'journals', journalId);
	mkdirSync(journalDir, { recursive: true });
	const db = createNodeDb(join(journalDir, 'journal.db'));
	db.pragma('journal_mode = WAL');
	db.exec('CREATE TABLE notes (id TEXT PRIMARY KEY, content TEXT NOT NULL); INSERT INTO notes VALUES (\'n1\', \'private test note\')');

	t.after(() => {
		db.close();
		closeRegistry();
		if (previousDataDir === undefined) delete process.env['FERMENTARIO_DATA_DIR'];
		else process.env['FERMENTARIO_DATA_DIR'] = previousDataDir;
		rmSync(dataDir, { recursive: true, force: true });
	});

	assert.deepEqual(getDatabaseBackupSettings(journalId), DEFAULT_DATABASE_BACKUP_SETTINGS);
	const first = createDatabaseBackup(journalId, db, 'manual');
	const second = createDatabaseBackup(journalId, db, 'automatic');
	const third = createDatabaseBackup(journalId, db, 'migration', 'pre-v1-to-v2');
	const all = listDatabaseBackups(journalId, 10);
	assert.equal(all.length, 3);
	assert.deepEqual(new Set(all.map((backup) => backup.kind)), new Set(['manual', 'automatic', 'migration']));
	assert.ok(all.every((backup) => backup.sizeBytes > 0));
	assert.ok(all.every((backup, index) => index === 0 || all[index - 1].createdAt >= backup.createdAt));

	const found = findDatabaseBackup(journalId, second.name);
	assert.ok(found);
	const backupDb = new Database(found.path, { readonly: true, fileMustExist: true });
	assert.equal(backupDb.pragma('quick_check', { simple: true }), 'ok');
	const savedNote = backupDb
		.prepare('SELECT content FROM notes WHERE id = ?')
		.get('n1') as { content: string } | undefined;
	assert.equal(savedNote?.content, 'private test note');
	backupDb.close();
	assert.equal(findDatabaseBackup(journalId, '../registry.db'), null);
	markDatabaseBackupUsedOnceToRestore(journalId, second.name);
	assert.equal(
		listDatabaseBackups(journalId, 10).find((backup) => backup.name === second.name)?.usedOnceToRestore,
		true
	);
	assert.throws(() => markDatabaseBackupUsedOnceToRestore(journalId, '../registry.db'), /Backup not found/);

	const directory = resolve(dataDir, 'backups', journalId);
	assert.equal(statSync(directory).mode & 0o777, 0o700);
	for (const entry of all) {
		assert.equal(statSync(resolve(directory, entry.name)).mode & 0o777, 0o600);
	}

	// Set distinct file times so the retention assertion does not depend on
	// filesystem timestamp granularity.
	for (const [index, backup] of [first, second, third].entries()) {
		const at = new Date(1_700_000_000_000 + index * 10_000);
		utimesSync(resolve(directory, backup.name), at, at);
	}
	setDatabaseBackupSettings(journalId, {
		enabled: true,
		intervalDays: 7,
		retentionCount: 2
	});
	const retained = listDatabaseBackups(journalId, 10);
	assert.equal(retained.length, 2);
	assert.deepEqual(retained.map((backup) => backup.name), [third.name, second.name]);
	assert.equal(retained.find((backup) => backup.name === second.name)?.usedOnceToRestore, true);

	setLastAutomaticBackupAt(journalId, 1_700_000_123_000);
	closeRegistry();
	assert.deepEqual(getDatabaseBackupSettings(journalId), {
		enabled: true,
		intervalDays: 7,
		retentionCount: 2
	});
	assert.equal(getLastAutomaticBackupAt(journalId), 1_700_000_123_000);
	assert.equal(
		listDatabaseBackups(journalId, 10).find((backup) => backup.name === second.name)?.usedOnceToRestore,
		true
	);
});
