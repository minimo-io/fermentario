import type { TodoItem } from '$lib/types';

export type UrgentTodoItem = TodoItem & { groupName: string };

let items = $state<UrgentTodoItem[]>([]);
let pending: Promise<void> | null = null;

async function load(): Promise<void> {
	if (pending) return pending;
	pending = (async () => {
		try {
			const response = await fetch('/api/todo/items?urgent=only');
			if (!response.ok) return;
			const data = (await response.json()) as { items?: UrgentTodoItem[] };
			items = Array.isArray(data.items) ? data.items : [];
		} catch {
			// Keep the last known urgent tasks when the app is offline.
		} finally {
			pending = null;
		}
	})();
	return pending;
}

export const urgentTasks = {
	get items() {
		return items;
	},
	load
};
