import assert from 'node:assert/strict';
import test from 'node:test';
import { createJournal } from '../src/lib/platform/journal.ts';
import { runMigrations } from '../src/lib/platform/migrations.ts';
import { createNodeDb } from '../src/lib/server/node-db.ts';

test('important notes persist, filter without changing order, and stay separate from featured', () => {
	const db = createNodeDb(':memory:');
	try {
		runMigrations(db);
		const journal = createJournal(db);
		const oldest = journal.createNote('oldest', 1_000);
		const middle = journal.createNote('middle', 2_000);
		const newest = journal.createNote('newest', 3_000);

		assert.equal(oldest.important, false);
		assert.equal(journal.setNoteImportant(oldest.id, true)?.important, true);
		assert.equal(journal.setNoteImportant(newest.id, true)?.important, true);
		assert.deepEqual(
			journal.listNotesPage({ important: 'only' }).notes.map((note) => note.id),
			[newest.id, oldest.id]
		);
		assert.deepEqual(
			journal.listNotesPage().notes.map((note) => note.id),
			[newest.id, middle.id, oldest.id]
		);
		assert.deepEqual(
			journal.listTimelinePage(10, null, null, false, true).notes.map((note) => note.id),
			[newest.id, oldest.id]
		);

		assert.equal(journal.setNoteFeatured(newest.id, true)?.important, true);
		assert.deepEqual(
			journal.listNotesPage({ featured: 'only' }).notes.map((note) => note.id),
			[newest.id]
		);
		assert.deepEqual(
			journal.listNotesPage({ important: 'only' }).notes.map((note) => note.id),
			[newest.id, oldest.id]
		);
		assert.equal(journal.setNoteImportant(oldest.id, false)?.important, false);
		assert.deepEqual(
			journal.listNotesPage({ important: 'only' }).notes.map((note) => note.id),
			[newest.id]
		);
	} finally {
		db.close();
	}
});
