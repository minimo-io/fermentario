/** One hit from the global search palette.
 *
 *  `library` and `influences` are reserved for their future sections. No query
 *  returns them yet, so the palette never renders an empty group. */
export type SearchKind = 'note' | 'todo' | 'principle' | 'holding' | 'trading' | 'library' | 'influences';

export interface SearchHit {
	kind: SearchKind;
	id: string;
	/** Notes only: whether the result is currently featured. */
	featured?: boolean;
	/** One-line preview, clipped around the first match. */
	text: string;
	/** Extra line under the preview: task group and state, holding type, org. */
	context: string;
	/** Sort timestamp: note/task update time, principle creation time. */
	at: number;
}

/** Results render in this order. Future kinds already have a slot. */
export const SEARCH_GROUPS: { kind: SearchKind; label: string }[] = [
	{ kind: 'note', label: 'Notes' },
	{ kind: 'todo', label: 'To-Do' },
	{ kind: 'principle', label: 'Principles' },
	{ kind: 'holding', label: 'Holdings' },
	{ kind: 'trading', label: 'Trading' },
	{ kind: 'library', label: 'Library' },
	{ kind: 'influences', label: 'Influences' }
];

/** Deep link for a hit. Future sections return null until their routes exist. */
export function searchHref(hit: Pick<SearchHit, 'kind' | 'id'>): string | null {
	switch (hit.kind) {
		case 'note':
			return `/admin/notes/${hit.id}`;
		case 'todo':
			return `/admin/todo/task/${hit.id}`;
		case 'principle':
			return `/admin/principles/${hit.id}`;
		case 'holding':
			return '/admin/stocks';
		case 'trading':
			// Trading ids are `<org>|<ticker>`, so a ticker opens its own venue.
			return `/admin/businesses/trading/${encodeURIComponent(hit.id.split('|')[0] ?? 'b3')}`;
		default:
			return null;
	}
}
