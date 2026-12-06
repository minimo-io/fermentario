<script lang="ts">
	/** Green marker: an unsaved editor draft exists for this item. The dot
	 *  spins while the journal copy is pending, so the list and the single
	 *  item show the upload in place. */
	type Props = {
		title?: string;
		syncing?: boolean;
	};
	let {
		title = 'An unsaved draft is kept for this item. Open Edit to continue.',
		syncing = false
	}: Props = $props();
</script>

<span
	class="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
	title={syncing ? 'Saving this draft to the journal…' : title}
>
	{#if syncing}
		<span
			class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500 motion-reduce:animate-none dark:bg-emerald-300"
			aria-hidden="true"
		></span>
	{/if}
	Draft{#if syncing}<span class="sr-only">, saving to the journal</span>{/if}
</span>
