import assert from 'node:assert/strict';
import test from 'node:test';
import { createJournal } from '../src/lib/platform/journal.ts';
import { runMigrations } from '../src/lib/platform/migrations.ts';
import { createNodeDb } from '../src/lib/server/node-db.ts';

test('tag metadata migration and updates preserve color and description independently', () => {
	const db = createNodeDb(':memory:');
	try {
		runMigrations(db);
		const journal = createJournal(db);

		assert.deepEqual(journal.getTagMetadata('  CuBiQ '), {
			tag: 'cubiq',
			color: 'gray',
			description: ''
		});
		journal.setTagMetadata(' CUBIQ ', { description: 'Brazilian asset manager' });
		assert.deepEqual(journal.getTagMetadata('cubiq'), {
			tag: 'cubiq',
			color: 'gray',
			description: 'Brazilian asset manager'
		});

		assert.equal(journal.setTagColor('cubiq', 'rose'), true);
		assert.deepEqual(journal.getTagMetadata('CUBIQ'), {
			tag: 'cubiq',
			color: 'rose',
			description: 'Brazilian asset manager'
		});
		journal.setTagMetadata('cubiq', { description: '' });
		assert.deepEqual(journal.getTagMetadata('cubiq'), {
			tag: 'cubiq',
			color: 'rose',
			description: ''
		});
		assert.equal(journal.setTagMetadata('', { description: 'invalid' }), null);
	} finally {
		db.close();
	}
});
