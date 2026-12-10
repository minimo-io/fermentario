import assert from 'node:assert/strict';
import test from 'node:test';
import {
	normalizeSearchMemoryQuery,
	parseSearchMemory,
	prioritizeRememberedNote,
	rememberSearchHit,
	SEARCH_MEMORY_LIMIT
} from '../src/lib/search-memory.ts';

test('an opened note moves to the front for the same case-insensitive query', () => {
	const memory = rememberSearchHit([], '  POV  ', 'note-2');
	const hits = [
		{ kind: 'note', id: 'note-1' },
		{ kind: 'todo', id: 'todo-1' },
		{ kind: 'note', id: 'note-2' }
	];

	assert.equal(normalizeSearchMemoryQuery(' POV '), 'pov');
	assert.deepEqual(
		prioritizeRememberedNote(hits, 'pov', memory).map((hit) => hit.id),
		['note-2', 'note-1', 'todo-1']
	);
});

test('each query keeps its latest opened note and memory stays bounded', () => {
	let memory = rememberSearchHit([], 'POV', 'note-old');
	memory = rememberSearchHit(memory, 'pov', 'note-new');
	assert.deepEqual(memory, [{ query: 'pov', noteId: 'note-new' }]);

	for (let i = 0; i < SEARCH_MEMORY_LIMIT + 12; i++) {
		memory = rememberSearchHit(memory, `query-${i}`, `note-${i}`);
	}
	assert.equal(memory.length, SEARCH_MEMORY_LIMIT);
	assert.equal(memory[0].query, `query-${SEARCH_MEMORY_LIMIT + 11}`);
});

test('stored memory accepts only small query-to-note entries', () => {
	assert.deepEqual(parseSearchMemory('{broken'), []);
	assert.deepEqual(parseSearchMemory('x'.repeat(16_385)), []);

	const memory = parseSearchMemory(JSON.stringify([
		{ query: 'POV', noteId: 'note-1' },
		{ query: 'pov', noteId: 'note-2' },
		{ query: 'x', noteId: 'too-short-query' },
		{ query: 'other', noteId: 'note-3' }
	]));
	assert.deepEqual(memory, [
		{ query: 'pov', noteId: 'note-1' },
		{ query: 'other', noteId: 'note-3' }
	]);
});

test('a remembered note never promotes a non-note hit or a stale id', () => {
	const memory = rememberSearchHit([], 'pov', 'note-1');
	const hits = [
		{ kind: 'todo', id: 'note-1' },
		{ kind: 'note', id: 'note-2' }
	];
	assert.equal(prioritizeRememberedNote(hits, 'pov', memory), hits);
	assert.equal(prioritizeRememberedNote(hits, 'other', memory), hits);
});
