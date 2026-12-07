export type ToastTone = 'error' | 'success';

export type ToastAction = { label: string; run: () => void };

export type ToastOptions = {
	/** A button shown beside the message. The toast dismisses before it runs. */
	action?: ToastAction;
	/** Milliseconds before the toast clears. Defaults by tone. */
	duration?: number;
	/** Label for the button that only dismisses an actionable toast. */
	dismissLabel?: string;
};

type CurrentToast = {
	text: string;
	tone: ToastTone;
	sound: boolean;
	duration: number;
	action?: ToastAction;
	dismissLabel: string;
};

/** One toast slot for final action results, shared by every route.
 *
 *  Mounted once in the root layout. Do not use it for progress or background
 *  work; the global loading pill covers waits. `sound: true` asks the global
 *  `Toasts` mount to play the attention ping next to the message — the only
 *  place sounds are ever played, so no caller needs its own audio code.
 *
 *  An `action` turns the toast into a small card with a button. Holding it
 *  pauses the timer, so the action stays reachable for keyboard and pointer
 *  users. */
class ToastStore {
	current = $state<CurrentToast | null>(null);
	#timer: ReturnType<typeof setTimeout> | undefined;
	#deadline = 0;
	#remaining = 0;
	#paused = false;

	show(text: string, tone: ToastTone = 'error', sound = false, options: ToastOptions = {}) {
		const duration = options.duration ?? (tone === 'success' ? 8000 : 4000);
		this.current = {
			text,
			tone,
			sound,
			duration,
			action: options.action,
			dismissLabel: options.dismissLabel ?? 'Dismiss'
		};
		this.#remaining = duration;
		this.#paused = false;
		this.#start();
	}

	dismiss() {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.current = null;
	}

	/** Stop the countdown while the toast has pointer or keyboard focus. */
	hold() {
		if (!this.current || this.#paused) return;
		this.#paused = true;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#remaining = Math.max(0, this.#deadline - Date.now());
	}

	release() {
		if (!this.current || !this.#paused) return;
		this.#paused = false;
		this.#start();
	}

	#start() {
		clearTimeout(this.#timer);
		this.#deadline = Date.now() + this.#remaining;
		this.#timer = setTimeout(() => this.dismiss(), this.#remaining);
	}
}

export const toast = new ToastStore();

export function showToast(text: string, tone: ToastTone = 'error', sound = false, options?: ToastOptions) {
	toast.show(text, tone, sound, options);
}
