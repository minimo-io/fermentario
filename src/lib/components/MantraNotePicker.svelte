<script lang="ts">
	type Hit = { id: string; text: string; context: string; kind: string };
	type Props = { noteId: string | null; onSelect: (id: string | null) => void; hint?: string };
	let { noteId, onSelect, hint }: Props = $props();
	let query = $state('');
	let hits = $state<Hit[]>([]);
	let selectedLabel = $state('');
	let searching = $state(false);
	let error = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let sequence = 0;

	$effect(() => {
		const id = noteId;
		if (!id) {
			selectedLabel = '';
			return;
		}
		void fetch(`/api/notes/${encodeURIComponent(id)}`)
			.then(async (response) => {
				if (!response.ok) throw new Error('Mantra note not found.');
				const data = await response.json();
				selectedLabel = data.note?.title || data.note?.content?.split('\n')[0] || 'Selected note';
			})
			.catch(() => (selectedLabel = 'Selected note unavailable'));
	});

	function search(value: string) {
		query = value;
		error = '';
		clearTimeout(timer);
		const mine = ++sequence;
		if (value.trim().length < 2) {
			hits = [];
			searching = false;
			return;
		}
		searching = true;
		timer = setTimeout(async () => {
			try {
				const response = await fetch(`/api/search?q=${encodeURIComponent(value.trim())}`);
				if (!response.ok) throw new Error('Could not search notes.');
				const data = await response.json();
				if (mine === sequence) hits = (data.hits ?? []).filter((hit: Hit) => hit.kind === 'note');
			} catch (cause) {
				if (mine === sequence) error = (cause as Error).message;
			} finally {
				if (mine === sequence) searching = false;
			}
		}, 150);
	}
</script>

<div class="space-y-2">
	<label class="block">
		<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">Mantra note</span>
		{#if hint}
			<span class="mb-1.5 block text-[11px] leading-snug text-stone-400 dark:text-stone-500">{hint}</span>
		{/if}
		<input
			value={query}
			oninput={(event) => search(event.currentTarget.value)}
			autocomplete="off"
			placeholder="Search notes to use as your Mantra"
			class="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950"
		/>
	</label>
	{#if noteId}
		<div class="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
			<span class="min-w-0 flex-1 truncate">Selected: {selectedLabel || noteId}</span>
			<button type="button" class="shrink-0 underline underline-offset-2" onclick={() => onSelect(null)}>Clear</button>
		</div>
	{/if}
	{#if searching}<p class="text-xs text-stone-400">Searching…</p>{/if}
	{#if error}<p role="alert" class="text-xs text-rose-600 dark:text-rose-400">{error}</p>{/if}
	{#if hits.length}
		<ul class="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-stone-200 p-1 dark:border-stone-800">
			{#each hits as hit (hit.id)}
				<li>
					<button
						type="button"
						class="w-full rounded-lg px-2.5 py-2 text-left text-xs text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
						onclick={() => { onSelect(hit.id); query = ''; hits = []; }}
					>
						<span class="block truncate font-medium">{hit.context || hit.text}</span>
						{#if hit.context && hit.text}<span class="mt-0.5 block truncate text-stone-400">{hit.text}</span>{/if}
					</button>
				</li>
			{/each}
		</ul>
	{:else if query.trim().length >= 2 && !searching && !error}
		<p class="text-xs text-stone-400">No matching notes.</p>
	{/if}
</div>
