import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { getDb } from './journal-store';

/**
 * The screen lock password. The browser only ever sends a candidate password;
 * the hash and its salt stay in the journal and are never returned.
 *
 * This is a screen lock, not authentication: it hides the app behind a
 * password in the browser that locked it. Clearing the site's data in that
 * browser removes the lock. The password in the journal still applies to every
 * browser that has a lock flag, and there is no recovery.
 */

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

/** scrypt cost. N must be a power of two; 16384 keeps one check near 50 ms. */
const KEY_LENGTH = 32;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;

type Row = { password_hash: string; password_salt: string; updated_at: number };

export type ScreenLockStatus = { configured: boolean; updatedAt: number };

export type ScreenLockChange =
	| { ok: true; status: ScreenLockStatus }
	| { ok: false; error: string };

function readRow(): Row | undefined {
	return getDb()
		.prepare('SELECT password_hash, password_salt, updated_at FROM screen_lock WHERE id = 1')
		.get() as Row | undefined;
}

function derive(password: string, salt: string, length: number): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		scryptCallback(password, salt, length, SCRYPT_OPTIONS, (error, key) => {
			if (error) reject(error);
			else resolve(key);
		});
	});
}

async function matches(password: string, row: Row): Promise<boolean> {
	const expected = Buffer.from(row.password_hash, 'hex');
	if (expected.length !== KEY_LENGTH) return false;
	const actual = await derive(password, row.password_salt, expected.length);
	return timingSafeEqual(expected, actual);
}

export function getScreenLockStatus(): ScreenLockStatus {
	const row = readRow();
	return { configured: !!row, updatedAt: row?.updated_at ?? 0 };
}

/** A password this app accepts, or null. The length check runs before the hash
 *  so an oversized body cannot start an expensive derivation. */
function acceptedPassword(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	if (value.length < MIN_PASSWORD_LENGTH || value.length > MAX_PASSWORD_LENGTH) return null;
	return value;
}

export async function verifyScreenLockPassword(password: unknown): Promise<boolean> {
	const row = readRow();
	if (!row) return false;
	const candidate = acceptedPassword(password);
	if (!candidate) return false;
	return matches(candidate, row);
}

/** Create the password, or replace it when the current one is supplied. */
export async function setScreenLockPassword(
	password: unknown,
	current?: unknown
): Promise<ScreenLockChange> {
	const next = acceptedPassword(password);
	if (!next) {
		return {
			ok: false,
			error: `Use between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`
		};
	}
	const row = readRow();
	if (row && !(await matches(typeof current === 'string' ? current : '', row))) {
		return { ok: false, error: 'The current password is not correct.' };
	}
	const salt = randomBytes(16).toString('hex');
	const hash = (await derive(next, salt, KEY_LENGTH)).toString('hex');
	getDb()
		.prepare(
			`INSERT INTO screen_lock (id, password_hash, password_salt, updated_at) VALUES (1, ?, ?, ?)
			 ON CONFLICT (id) DO UPDATE SET password_hash = excluded.password_hash, password_salt = excluded.password_salt, updated_at = excluded.updated_at`
		)
		.run(hash, salt, Date.now());
	return { ok: true, status: getScreenLockStatus() };
}

export async function clearScreenLockPassword(current: unknown): Promise<ScreenLockChange> {
	const row = readRow();
	if (!row) return { ok: true, status: getScreenLockStatus() };
	if (typeof current !== 'string' || !(await matches(current, row))) {
		return { ok: false, error: 'The current password is not correct.' };
	}
	getDb().prepare('DELETE FROM screen_lock WHERE id = 1').run();
	return { ok: true, status: getScreenLockStatus() };
}
