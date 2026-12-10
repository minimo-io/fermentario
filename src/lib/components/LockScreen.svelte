<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Lock from '@lucide/svelte/icons/lock';
	import { screenLock } from '$lib/screen-lock.svelte';

	let password = $state('');
	let panel = $state<HTMLDivElement | null>(null);
	let input = $state<HTMLInputElement | null>(null);
	let unlockButton = $state<HTMLButtonElement | null>(null);

	const noPassword = $derived(screenLock.configured === false);

	onMount(() => {
		focusMain();
		// The status tells whether this lock needs a password. Until it answers,
		// the password form shows; without a password it becomes a button.
		void screenLock.status().then(async () => {
			await tick();
			focusMain();
		});
		// A key inside the panel still belongs to this screen: stop it before
		// the document and window listeners see it, but let the input work.
		panel?.addEventListener('keydown', stopInside);
		document.addEventListener('focusin', keepFocus);
		return () => {
			panel?.removeEventListener('keydown', stopInside);
			document.removeEventListener('focusin', keepFocus);
		};
	});

	function focusMain() {
		if (noPassword) unlockButton?.focus({ preventScroll: true });
		else input?.focus({ preventScroll: true });
	}

	function stopInside(event: KeyboardEvent) {
		event.stopPropagation();
	}

	/**
	 * While locked, no other listener sees a key: search, note shortcuts and
	 * the admin digits all listen on the window or the document.
	 */
	function guard(event: KeyboardEvent) {
		if (panel && event.target instanceof Node && panel.contains(event.target)) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	}

	/** Nothing behind the lock may take focus, including the browser's own
	 *  tab cycle out of the panel. */
	function keepFocus(event: FocusEvent) {
		if (panel && event.target instanceof Node && panel.contains(event.target)) return;
		focusMain();
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (screenLock.busy) return;
		void screenLock.unlock(password).then((ok) => {
			if (ok) return;
			password = '';
			input?.focus({ preventScroll: true });
		});
	}
</script>

<svelte:window onkeydowncapture={guard} />

<div
	class="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-stone-100 p-4 dark:bg-stone-950"
	role="dialog"
	aria-modal="true"
	aria-label="Screen locked"
	tabindex="-1"
>
	<div bind:this={panel} class="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-stone-900">
		<div class="mb-5 flex flex-col items-center text-center">
			<span class="mb-3 grid h-11 w-11 place-items-center rounded-full bg-stone-900 text-white dark:bg-stone-700">
				<Lock class="h-5 w-5" aria-hidden="true" />
			</span>
			<h1 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Screen locked</h1>
			<p class="mt-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
				{noPassword
					? 'This journal has no screen password. Unlock to continue.'
					: 'Enter your screen password to continue.'}
			</p>
		</div>

		{#if noPassword}
			<button
				bind:this={unlockButton}
				type="button"
				class="min-h-10 w-full rounded-full bg-stone-900 px-4 text-sm font-medium text-white dark:bg-stone-700"
				onclick={() => screenLock.release()}
			>
				Unlock
			</button>
		{:else}
			<form onsubmit={submit} class="space-y-3">
				<label class="block">
					<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">Password</span>
					<input
						bind:this={input}
						bind:value={password}
						type="password"
						autocomplete="current-password"
						autocapitalize="off"
						autocorrect="off"
						spellcheck="false"
						disabled={screenLock.busy}
						class="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
					/>
				</label>
				{#if screenLock.error}
					<p role="alert" class="text-xs text-rose-600 dark:text-rose-400">{screenLock.error}</p>
				{/if}
				<button
					type="submit"
					class="min-h-10 w-full rounded-full bg-stone-900 px-4 text-sm font-medium text-white disabled:opacity-60 dark:bg-stone-700"
					disabled={screenLock.busy || !password}
				>
					{screenLock.busy ? 'Checking…' : 'Unlock'}
				</button>
			</form>
		{/if}
	</div>
</div>
