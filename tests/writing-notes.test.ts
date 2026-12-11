import assert from 'node:assert/strict';
import test from 'node:test';
import { createJournal } from '../src/lib/platform/journal.ts';
import { runMigrations } from '../src/lib/platform/migrations.ts';
import { createNodeDb } from '../src/lib/server/node-db.ts';
import { isGeneratedWritingTitle, writingTitleFromText } from '../src/lib/writing-title.ts';

test('writing notes have a distinct kind and stay in the note timeline', () => {
	const db = createNodeDb(':memory:');
	try {
		runMigrations(db);
		const journal = createJournal(db);
		const regular = journal.createNote('Regular note', 1_000);
		const writing = journal.createNote(
			'First paragraph\n\nMore detail',
			2_000,
			undefined,
			'First paragraph\n\nMore detail',
			'',
			'writing',
			'First paragraph'
		);

		assert.equal(regular.kind, 'note');
		assert.equal(journal.getNote(writing.id)?.kind, 'writing');
		assert.deepEqual(journal.listNotesPage({ kind: 'writing' }).notes.map((note) => note.id), [writing.id]);
		assert.deepEqual(journal.listNotesPage({ kind: 'note' }).notes.map((note) => note.id), [regular.id]);
		assert.ok(journal.listTimelinePage(10, null, null, false).notes.some((note) => note.id === writing.id));
	} finally {
		db.close();
	}
});

test('writing titles use a concise first-paragraph title and recognize legacy lengths', () => {
	assert.equal(writingTitleFromText('  One idea\nwith a wrapped line\n\nLater detail'), 'One idea with a wrapped line');
	const text = `${'a'.repeat(130)}\n\nSecond paragraph`;
	const title = writingTitleFromText(text);
	assert.equal(title.length, 60);
	assert.equal(title, `${'a'.repeat(59)}…`);
	assert.equal(isGeneratedWritingTitle(title, text), true);
	assert.equal(isGeneratedWritingTitle(`${'a'.repeat(119)}…`, text), true);
	assert.equal(isGeneratedWritingTitle('A custom title', 'The idea text.'), false);
	assert.equal(isGeneratedWritingTitle('', 'The idea text.'), false);
});
