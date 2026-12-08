import { vault } from '$lib/vault.svelte';

/**
 * The screen lock. `locked` is persisted in this browser only
 * (`ferm:screen-lock`), so a reload stays locked and another browser is not
 * affected. The password itself lives in the journal as a scrypt hash: the
 * browser can only ask the server to check a candidate.
 */

const STORAGE_KEY = 'ferm:screen-lock';

type Status = { configured: boolean; updatedAt: number };

class ScreenLock {
	locked = $state(false);
	/** null until a status request answered. */
	configured = $state<boolean | null>(null);
	busy = $state(false);
	error = $state('');
	private started = false;

	/** Read the stored flag and follow the other tabs. Runs once, from the root
	 *  layout, so every page sees the same state. */
	init() {
		if (this.started || typeof window === 'undefined') return;
		this.started = true;
		try {
			this.locked = localStorage.getItem(STORAGE_KEY) === '1';
		} catch {
			// Storage can be blocked: the lock then lasts for this page only.
		}
		window.addEventListener('storage', this.onStorage);
	}

	async status(): Promise<Status | null> {
		try {
			const response = await fetch('/api/security', { cache: 'no-store' });
			if (!response.ok) return null;
			const data = (await response.json()) as Status;
			this.configured = !!data.configured;
			return data;
		} catch {
			return null;
		}
	}

	/** Ask the server first: locking without a password would hide the app
	 *  behind a screen nobody can unlock. */
	async lock(): Promise<{ ok: boolean; error?: string }> {
		const status = await this.status();
		if (!status) return { ok: false, error: 'The server did not answer. The screen is not locked.' };
		if (!status.configured) {
			return { ok: false, error: 'Set a screen password in Settings → Security first.' };
		}
		vault.lock();
		this.error = '';
		this.setLocked(true);
		return { ok: true };
	}

	async unlock(password: string): Promise<boolean> {
		if (this.busy) return false;
		this.busy = true;
		this.error = '';
		try {
			const response = await fetch('/api/security/unlock', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ password })
			});
			const data = (await response.json().catch(() => null)) as { error?: string } | null;
			if (response.ok) {
				this.setLocked(false);
				return true;
			}
			this.error = data?.error ?? 'The password is not correct.';
			return false;
		} catch {
			this.error = 'The server did not answer. Try again.';
			return false;
		} finally {
			this.busy = false;
		}
	}

	/** Drop the lock without a password. Only for the case where the journal
	 *  has no screen password: then there is nothing to unlock. */
	release() {
		this.error = '';
		this.setLocked(false);
	}

	private setLocked(locked: boolean) {
		this.locked = locked;
		try {
			if (locked) localStorage.setItem(STORAGE_KEY, '1');
			else localStorage.removeItem(STORAGE_KEY);
		} catch {
			// Storage can be blocked; the state still applies to this page.
		}
	}

	private onStorage = (event: StorageEvent) => {
		if (event.key !== STORAGE_KEY) return;
		this.locked = event.newValue === '1';
		this.error = '';
	};
}

export const screenLock = new ScreenLock();
