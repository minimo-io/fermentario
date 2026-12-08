import { randomBytes } from 'node:crypto';

const CAPABILITY_TTL_MS = 2 * 60_000;
const MAX_API_CALLS = 100;

type Capability = {
	journalId: string;
	origin: string;
	expiresAt: number;
	calls: number;
};

const capabilities = new Map<string, Capability>();

export function createAgentApiCapability(journalId: string, origin: string): string {
	const token = randomBytes(32).toString('base64url');
	capabilities.set(token, {
		journalId,
		origin,
		expiresAt: Date.now() + CAPABILITY_TTL_MS,
		calls: 0
	});
	return token;
}

export function useAgentApiCapability(
	token: string,
	journalId: string | null,
	origin: string
): boolean {
	const capability = capabilities.get(token);
	if (!capability) return false;
	if (
		Date.now() > capability.expiresAt ||
		!journalId ||
		capability.journalId !== journalId ||
		capability.origin !== origin ||
		capability.calls >= MAX_API_CALLS
	) {
		capabilities.delete(token);
		return false;
	}
	capability.calls++;
	return true;
}

export function revokeAgentApiCapability(token: string): void {
	capabilities.delete(token);
}
