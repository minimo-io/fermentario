import assert from 'node:assert/strict';
import test from 'node:test';
import {
	createAgentApiCapability,
	revokeAgentApiCapability,
	useAgentApiCapability
} from '../src/lib/server/agent-api-capability.ts';

test('agent API capability is bound to one journal and request origin', () => {
	const token = createAgentApiCapability('journal-1', 'https://fermentario.test');
	assert.equal(useAgentApiCapability(token, 'journal-2', 'https://fermentario.test'), false);
	assert.equal(useAgentApiCapability(token, 'journal-1', 'https://fermentario.test'), false);

	const next = createAgentApiCapability('journal-1', 'https://fermentario.test');
	assert.equal(useAgentApiCapability(next, 'journal-1', 'http://fermentario.test'), false);
	assert.equal(useAgentApiCapability(next, 'journal-1', 'https://fermentario.test'), false);
});

test('agent API capability can be revoked and has a bounded call count', () => {
	const token = createAgentApiCapability('journal-1', 'http://127.0.0.1:4173');
	for (let i = 0; i < 100; i++) {
		assert.equal(useAgentApiCapability(token, 'journal-1', 'http://127.0.0.1:4173'), true);
	}
	assert.equal(useAgentApiCapability(token, 'journal-1', 'http://127.0.0.1:4173'), false);

	const revocable = createAgentApiCapability('journal-1', 'http://127.0.0.1:4173');
	revokeAgentApiCapability(revocable);
	assert.equal(useAgentApiCapability(revocable, 'journal-1', 'http://127.0.0.1:4173'), false);
});
