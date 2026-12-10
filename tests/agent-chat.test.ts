import assert from 'node:assert/strict';
import test from 'node:test';
import {
	compactAgentHistory,
	createCodexEventParser,
	isLegacyOpenCodeAgentError,
	parseCodexEvent,
	parseOpenCodeEvent
} from '../src/lib/agent-chat.ts';
import { classifySkillCopy, getBundledSkillInstructions } from '../src/lib/server/agent-skill.ts';

test('keeps only a bounded recent history when starting a new CLI session', () => {
	const history = compactAgentHistory(Array.from({ length: 20 }, (_, i) => ({
		role: i % 2 ? 'assistant' : 'user',
		content: `${i}: ${'x'.repeat(2_000)}`
	})));
	assert.ok(history.length <= 8);
	assert.ok(history.reduce((size, turn) => size + turn.content.length, 0) <= 8_000);
	assert.match(history.at(-1)?.content ?? '', /^19:/);
});

test('recognizes only the removed Fermentario OpenCode agent error', () => {
	assert.equal(isLegacyOpenCodeAgentError('Agent not found: fermentario'), true);
	assert.equal(isLegacyOpenCodeAgentError('Agent "fermentario" not found'), true);
	assert.equal(isLegacyOpenCodeAgentError('Agent not found: build'), false);
	assert.equal(isLegacyOpenCodeAgentError('The model is not found.'), false);
});

test('streams OpenCode user-facing text but never reasoning text', () => {
	const answer = parseOpenCodeEvent(JSON.stringify({
		type: 'text',
		sessionID: 'ses_12345678',
		part: { type: 'text', text: 'Visible answer' }
	}));
	assert.equal(answer.text, 'Visible answer');
	assert.equal(answer.sessionId, 'ses_12345678');
	const reasoning = parseOpenCodeEvent(JSON.stringify({
		type: 'reasoning.delta',
		part: { type: 'reasoning', text: 'Private reasoning' }
	}));
	assert.equal(reasoning.text, undefined);
});

test('surfaces provider errors from CLI events instead of dropping them', () => {
	const openCode = parseOpenCodeEvent(JSON.stringify({
		type: 'error',
		error: { type: 'provider.free-limit', message: 'Free usage limit reached.' }
	}));
	assert.equal(openCode.error, 'Free usage limit reached.');
	const codex = parseCodexEvent(JSON.stringify({ type: 'error', message: 'Model quota exceeded.' }));
	assert.equal(codex.error, 'Model quota exceeded.');
	const answer = parseOpenCodeEvent(JSON.stringify({
		type: 'text',
		part: { type: 'text', text: 'Visible answer' }
	}));
	assert.equal(answer.error, undefined);
});

test('reads Codex session and assistant-message events, not reasoning items', () => {
	const sessionId = '123e4567-e89b-42d3-a456-426614174000';
	const parse = createCodexEventParser();
	assert.deepEqual(
		parse(JSON.stringify({ type: 'thread.started', thread_id: sessionId })),
		{ sessionId, progress: undefined, text: undefined }
	);
	assert.equal(
		parse(JSON.stringify({
			type: 'item.started',
			item: { id: 'answer-1', type: 'agent_message' }
		})).text,
		undefined
	);
	assert.equal(
		parse(JSON.stringify({
			type: 'item.delta',
			item_id: 'answer-1',
			delta: 'Visible '
		})).text,
		'Visible '
	);
	assert.equal(
		parse(JSON.stringify({
			type: 'item.delta',
			item_id: 'answer-1',
			delta: 'answer'
		})).text,
		'answer'
	);
	assert.equal(
		parse(JSON.stringify({
			type: 'item.completed',
			item: { id: 'answer-1', type: 'agent_message', text: 'Visible answer' }
		})).text,
		undefined,
		'completion must not repeat text already sent in deltas'
	);
	assert.equal(parseCodexEvent(JSON.stringify({
		type: 'item.completed',
		item: { type: 'agent_message', text: 'Complete answer' }
	})).text, 'Complete answer', 'completion-only CLI output still works');
	assert.equal(
		parse(JSON.stringify({
			type: 'item.completed',
			item: { id: 'reasoning-1', type: 'reasoning', text: 'Private reasoning' }
		})).text,
		undefined
	);
});

test('skill updates distinguish managed, modified and unknown copies', () => {
	const current = { version: '1.1.0', sha256: 'new-hash' };
	assert.equal(
		classifySkillCopy(current, 'old-hash', { version: '1.0.0', sha256: 'old-hash' }).state,
		'update-available'
	);
	assert.equal(
		classifySkillCopy(current, 'edited-hash', { version: '1.0.0', sha256: 'old-hash' }).state,
		'modified'
	);
	assert.equal(classifySkillCopy(current, 'old-hash', null).state, 'unknown');
	assert.equal(classifySkillCopy(current, 'new-hash', null).state, 'current');
});

test('bundled Fermentario API skill tells Agent Chat to query live routes', () => {
	const skill = getBundledSkillInstructions();
	assert.match(skill, /Live API tools in Agent Chat/);
	assert.match(skill, /fresh HTTP GET request/);
	assert.match(skill, /follow `hasMore` and `nextCursor`/);
	assert.doesNotMatch(skill, /The snapshot may omit older records/);
});
