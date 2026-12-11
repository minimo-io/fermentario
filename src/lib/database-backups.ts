export const BACKUP_RETENTION_MIN = 1;
export const BACKUP_RETENTION_MAX = 20;
export const BACKUP_INTERVAL_DAYS = [1, 7] as const;
export const BACKUP_LIST_LIMIT = 10;

export type BackupIntervalDays = (typeof BACKUP_INTERVAL_DAYS)[number];
export type DatabaseBackupKind = 'automatic' | 'manual' | 'migration' | 'legacy';

export interface DatabaseBackupSettings {
	enabled: boolean;
	intervalDays: BackupIntervalDays;
	retentionCount: number;
}

export interface DatabaseBackup {
	name: string;
	createdAt: number;
	sizeBytes: number;
	kind: DatabaseBackupKind;
	usedOnceToRestore?: boolean;
}

export const DEFAULT_DATABASE_BACKUP_SETTINGS: DatabaseBackupSettings = {
	enabled: false,
	intervalDays: 1,
	retentionCount: 5
};

/** Accept a complete settings object, never partial or out-of-range values. */
export function parseDatabaseBackupSettings(value: unknown): DatabaseBackupSettings | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const input = value as Record<string, unknown>;
	if (typeof input.enabled !== 'boolean') return null;
	if (
		typeof input.intervalDays !== 'number' ||
		!BACKUP_INTERVAL_DAYS.includes(input.intervalDays as BackupIntervalDays)
	) {
		return null;
	}
	if (
		typeof input.retentionCount !== 'number' ||
		!Number.isInteger(input.retentionCount) ||
		input.retentionCount < BACKUP_RETENTION_MIN ||
		input.retentionCount > BACKUP_RETENTION_MAX
	) {
		return null;
	}
	return {
		enabled: input.enabled,
		intervalDays: input.intervalDays as BackupIntervalDays,
		retentionCount: input.retentionCount
	};
}

export function automaticBackupIsDue(
	lastBackupAt: number,
	now: number,
	intervalDays: BackupIntervalDays
): boolean {
	return lastBackupAt <= 0 || now - lastBackupAt >= intervalDays * 24 * 60 * 60 * 1000;
}
