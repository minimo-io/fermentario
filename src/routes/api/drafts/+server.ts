import { json } from '@sveltejs/kit';
import { getDb, getActiveJournalInfo } from '$lib/server/journal-store';

const kinds = new Set(['note', 'principle', 'task']);
const tables: Record<string, string> = { note: 'notes', principle: 'principles', task: 'todo_items' };

type DraftRow = {
	kind: string;
	item_id: string;
	base: string;
	values_json: string;
	version: string;
	updated_at: number;
	device: string;
};

function toDraft(row: DraftRow) {
	return {
		kind: row.kind,
		itemId: row.item_id,
		base: JSON.parse(row.base),
		values: JSON.parse(row.values_json),
		version: row.version,
		updatedAt: row.updated_at,
		device: row.device
	};
}

export function GET() {
	const journal = getActiveJournalInfo();
	if (!journal) return json({ error: 'No active journal' }, { status: 503 });
	const rows = getDb()
		.prepare('SELECT kind, item_id, base, values_json, version, updated_at, device FROM editor_drafts')
		.all() as DraftRow[];
	return json({ journalId: journal.id, drafts: rows.map(toDraft) });
}

export async function PUT({ request }) {
	const body = await request.json().catch(() => null);
	const journal = getActiveJournalInfo();
	if (!journal) return json({ error: 'No active journal' }, { status: 503 });
	if (
		!body ||
		body.journalId !== journal.id ||
		!kinds.has(body.kind) ||
		typeof body.itemId !== 'string' ||
		!body.itemId ||
		!body.base ||
		typeof body.base !== 'object' ||
		Array.isArray(body.base) ||
		!body.values ||
		typeof body.values !== 'object' ||
		Array.isArray(body.values) ||
		!(body.expectedVersion === null || typeof body.expectedVersion === 'string') ||
		!(body.device === undefined || typeof body.device === 'string')
	) {
		return json({ error: 'Invalid draft or journal' }, { status: 400 });
	}
	const base = JSON.stringify(body.base);
	const values = JSON.stringify(body.values);
	if (base.length + values.length > 8_000_000) return json({ error: 'Draft is too large' }, { status: 413 });
	const device = typeof body.device === 'string' ? body.device.slice(0, 100) : '';
	const db = getDb();
	// A new-task draft has no task row yet: `new:<groupId>` drafts check the
	// destination group instead of a todo item.
	const newTaskGroupId = body.kind === 'task' && body.itemId.startsWith('new:')
		? body.itemId.slice(4)
		: null;
	const result = db.transaction(() => {
		const exists = newTaskGroupId !== null
			? !!db.prepare('SELECT id FROM todo_groups WHERE id = ?').get(newTaskGroupId)
			: !!db.prepare(`SELECT id FROM ${tables[body.kind]} WHERE id = ?`).get(body.itemId);
		if (!exists)
			return { status: 404, body: { error: 'Item not found' } };
		const current = db
			.prepare('SELECT version FROM editor_drafts WHERE kind = ? AND item_id = ?')
			.get(body.kind, body.itemId) as { version: string } | undefined;
		if ((current?.version ?? null) !== body.expectedVersion) {
			const row = db
				.prepare(
					'SELECT kind, item_id, base, values_json, version, updated_at, device FROM editor_drafts WHERE kind = ? AND item_id = ?'
				)
				.get(body.kind, body.itemId) as DraftRow | undefined;
			return {
				status: 409,
				body: {
					error: 'Draft changed on another device',
					...(row ? toDraft(row) : { version: null })
				}
			};
		}
		const version = crypto.randomUUID();
		const updatedAt = Date.now();
		db.prepare(
			`INSERT INTO editor_drafts (kind, item_id, base, values_json, version, updated_at, device)
			VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(kind, item_id) DO UPDATE SET
			base = excluded.base, values_json = excluded.values_json, version = excluded.version,
			updated_at = excluded.updated_at, device = excluded.device`
		).run(body.kind, body.itemId, base, values, version, updatedAt, device);
		return { status: 200, body: { version, updatedAt } };
	});
	return json(result.body, { status: result.status });
}

export async function DELETE({ request }) {
	const body = await request.json().catch(() => null);
	const journal = getActiveJournalInfo();
	if (!journal) return json({ error: 'No active journal' }, { status: 503 });
	if (
		!body ||
		body.journalId !== journal.id ||
		!kinds.has(body.kind) ||
		typeof body.itemId !== 'string' ||
		!(body.expectedVersion === null || typeof body.expectedVersion === 'string')
	) {
		return json({ error: 'Invalid draft or journal' }, { status: 400 });
	}
	// A null version is an explicit "this draft is obsolete": the editor
	// saved the item and must not leave a stale row behind.
	const removed =
		body.expectedVersion === null
			? getDb().prepare('DELETE FROM editor_drafts WHERE kind = ? AND item_id = ?').run(body.kind, body.itemId)
					.changes
			: getDb()
					.prepare('DELETE FROM editor_drafts WHERE kind = ? AND item_id = ? AND version = ?')
					.run(body.kind, body.itemId, body.expectedVersion).changes;
	return removed ? json({ ok: true }) : json({ error: 'Draft changed or was removed' }, { status: 409 });
}
