<script lang="ts">
	import { toast } from '$lib/toast.svelte';
	import { playPing } from '$lib/sound';

	// The one place sounds are played: a toast asked for it when it appeared.
	// The effect reads `toast.current`, so it fires per shown toast, not per
	// frame; soundless toasts never reach playPing.
	$effect(() => {
		if (toast.current?.sound) playPing();
	});

	function runAction() {
		const action = toast.current?.action;
		toast.dismiss();
		action?.run();
	}
</script>

{#if toast.current}
	<div class="pointer-events-none fixed inset-x-0 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-[70] flex justify-center px-6">
		{#if toast.current.action}
			{@const success = toast.current.tone === 'success'}
			<div
				class="pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-2xl border px-4 py-3 shadow-lg sm:flex-row sm:items-center sm:gap-3 {success
					? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900/70 dark:bg-emerald-950/40'
					: 'border-rose-200 bg-rose-50 dark:border-rose-900/70 dark:bg-rose-950/40'}"
				role="group"
				onmouseenter={() => toast.hold()}
				onmouseleave={() => toast.release()}
				onfocusin={() => toast.hold()}
				onfocusout={() => toast.release()}
			>
				<p class="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium {success
					? 'text-emerald-900 dark:text-emerald-100'
					: 'text-rose-900 dark:text-rose-100'}" role="status" aria-live="polite" aria-atomic="true">
					<span class="h-1.5 w-1.5 shrink-0 rounded-full {success ? 'bg-emerald-500' : 'bg-rose-500'}" aria-hidden="true"></span>
					<span class="min-w-0">{toast.current.text}</span>
				</p>
				<div class="flex shrink-0 items-center gap-1 self-end sm:self-auto">
					<button
						type="button"
						class="rounded-full px-3 py-1.5 text-xs font-medium text-white {success
							? 'bg-emerald-600 hover:bg-emerald-700'
							: 'bg-rose-600 hover:bg-rose-700'}"
						onclick={runAction}
					>{toast.current.action.label}</button>
					<button
						type="button"
						class="rounded-full px-3 py-1.5 text-xs font-medium {success
							? 'text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40'
							: 'text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/40'}"
						onclick={() => toast.dismiss()}
					>{toast.current.dismissLabel}</button>
				</div>
			</div>
		{:else}
			<p class="rounded-full px-4 py-1.5 text-xs shadow-sm {toast.current.tone === 'success' ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'}">{toast.current.text}</p>
		{/if}
	</div>
{/if}
