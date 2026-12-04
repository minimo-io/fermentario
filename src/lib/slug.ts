/** URL slugs for To-Do groups.
 *
 *  A group keeps its slug when renamed, so a saved link keeps working. Two
 *  groups with the same name get `-2`, `-3`, and so on. `progress` and `task`
 *  are reserved by the To-Do routes and never become a group slug. */
const RESERVED = new Set(['progress', 'task']);

export function slugifyName(name: string): string {
	const base = name
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40)
		.replace(/-+$/g, '');
	return base || 'list';
}

/** First free slug for `name`: the base, or the base with the next free
 *  numeric suffix. `taken` holds slugs already in use. */
export function uniqueSlug(name: string, taken: Iterable<string>): string {
	const used = new Set(taken);
	const base = slugifyName(name);
	if (!RESERVED.has(base) && !used.has(base)) return base;
	for (let i = 2; ; i++) {
		const candidate = `${base}-${i}`;
		if (!RESERVED.has(candidate) && !used.has(candidate)) return candidate;
	}
}
