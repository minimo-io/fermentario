import { untrack } from 'svelte';

/** Non-blocking progress feed for route changes and `loading.track()` waits.
 *
 *  The compact bar at the top of the viewport keeps content readable and
 *  interactive; the static `#boot-loader` shows the same bar before hydration.
 *  Nested entries are safe because only the counter's final zero hides it. */
class LoadingStore {
	pending = $state(0);

	async track<T>(work: Promise<T> | (() => Promise<T>)): Promise<T> {
		// Callers often start loads inside $effect. An untracked write keeps
		// that effect from subscribing to `pending` and retriggering itself.
		untrack(() => {
			this.pending += 1;
		});
		try {
			return await (typeof work === 'function' ? work() : work);
		} finally {
			untrack(() => {
				this.pending = Math.max(0, this.pending - 1);
			});
		}
	}
}

export const loading = new LoadingStore();
