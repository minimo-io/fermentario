import { TAG_PALETTE, DEFAULT_TAG_COLOR, isTagColorKey, type TagColorKey } from '$lib/tag-palette';

/** One shared registry: every chip reads from here, so one change recolors
 *  the tag everywhere. Loaded once per page mount; SSR renders gray. */
class TagColorStore {
	colors = $state<Record<string, string>>({});
	private loading: Promise<void> | null = null;

	load(): Promise<void> {
		this.loading ??= (async () => {
			try {
				const d = await (await fetch('/api/tags')).json();
				const raw = (d?.colors ?? {}) as Record<string, unknown>;
				const clean: Record<string, string> = {};
				for (const [t, c] of Object.entries(raw)) {
					if (isTagColorKey(c)) clean[t] = c;
				}
				this.colors = clean;
			} catch {}
		})();
		return this.loading;
	}

	/** A restore can replace the whole table, so drop the cached promise. */
	async reload(): Promise<void> {
		this.loading = null;
		await this.load();
	}

	key(tag: string): TagColorKey {
		const c = this.colors[tag];
		return isTagColorKey(c) ? c : DEFAULT_TAG_COLOR;
	}

	chip(tag: string): string {
		return TAG_PALETTE[this.key(tag)].chip;
	}

	dot(tag: string): string {
		return TAG_PALETTE[this.key(tag)].dot;
	}

	async set(tag: string, color: TagColorKey): Promise<void> {
		await this.update(tag, { color });
	}

	async update(
		tag: string,
		updates: { color?: TagColorKey; description?: string }
	): Promise<{ tag: string; color: TagColorKey; description: string }> {
		const cleanTag = tag.trim().toLowerCase();
		if (!cleanTag) throw new Error('Tag is required.');
		const previousColor = this.colors[cleanTag];
		if (updates.color !== undefined) {
			this.colors = { ...this.colors, [cleanTag]: updates.color };
		}
		try {
			const res = await fetch(`/api/tags/${encodeURIComponent(cleanTag)}`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(updates)
			});
			const data = await res.json().catch(() => null);
			if (!res.ok) throw new Error(data?.error ?? 'Failed to save tag.');
			const color = isTagColorKey(data?.color) ? data.color : this.key(cleanTag);
			this.colors = { ...this.colors, [cleanTag]: color };
			return {
				tag: typeof data?.tag === 'string' ? data.tag : cleanTag,
				color,
				description: typeof data?.description === 'string' ? data.description : ''
			};
		} catch (e) {
			if (updates.color === undefined) throw e;
			if (previousColor === undefined) {
				const next = { ...this.colors };
				delete next[cleanTag];
				this.colors = next;
			} else {
				this.colors = { ...this.colors, [cleanTag]: previousColor };
			}
			throw e;
		}
	}
}

export const tagColors = new TagColorStore();
