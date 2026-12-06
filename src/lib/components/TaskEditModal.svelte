<script lang="ts">
	import { browser } from '$app/environment';
	import { fade, fly } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import { loading } from '$lib/loading.svelte';
	import { withSubgroupPrefix } from '$lib/subgroups';
	import { youTubeWatchUrl } from '$lib/youtube';
	import DraftConflictDialog from '$lib/components/DraftConflictDialog.svelte';
	import { drafts } from '$lib/drafts.svelte';
	import { sameValues } from '$lib/draft-storage';
	import type { TodoGroup, TodoItem } from '$lib/types';

	type Props = {
		item: TodoItem;
		groups: TodoGroup[];
		onSaved: (item: TodoItem, moved: boolean) => void;
		onClose: () => void;
		onError: (msg: string) => void;
	};
	let { item, groups, onSaved, onClose, onError }: Props = $props();

	// The modal edits the full line: subgroup prefix and hashtags included,
	// so saving never silently drops either.
	function taskBase(target: TodoItem) {
		const full = withSubgroupPrefix(target.subgroup, target.content);
		return {
			text: target.tags.length ? `${full} ${target.tags.map((t) => `#${t}`).join(' ')}` : full,
			video: target.video ? youTubeWatchUrl(target.video) : '',
			group: target.group_id
		};
	}

	// svelte-ignore state_referenced_locally
	const savedBase = taskBase(item);
	// svelte-ignore state_referenced_locally
	const opened = browser ? drafts.open('task', item.id, savedBase) : null;
	// svelte-ignore state_referenced_locally
	let text = $state(
		typeof opened?.values?.text === 'string' ? opened.values.text : savedBase.text
	);
	// svelte-ignore state_referenced_locally
	let video = $state(
		typeof opened?.values?.video === 'string' ? opened.values.video : savedBase.video
	);
	// svelte-ignore state_referenced_locally
	let group = $state(
		typeof opened?.values?.group === 'string' ? opened.values.group : savedBase.group
	);
	let conflict = $derived(drafts.conflict('task', item.id));
	let savedChanged = $state(opened?.savedChanged ?? false);
	let field = $state<HTMLTextAreaElement | null>(null);
	let saving = $state(false);

	$effect(() => {
		if (field) {
			field.focus();
			autosize();
		}
	});

	$effect(() => {
		void text;
		autosize();
	});

	function autosize() {
		if (!field) return;
		field.style.height = 'auto';
		field.style.height = `${field.scrollHeight}px`;
	}

	function persist() {
		const values = { text, video, group };
		if (sameValues(values, savedBase)) {
			if (drafts.has('task', item.id)) drafts.clear('task', item.id);
			return;
		}
		drafts.write('task', item.id, savedBase, values);
	}

	function useSaved() {
		void drafts.clear('task', item.id);
		text = savedBase.text;
		video = savedBase.video;
		group = savedBase.group;
		savedChanged = false;
	}

	function useOtherDraft() {
		const values = drafts.useRemote('task', item.id);
		if (!values) return;
		if (typeof values.text === 'string') text = values.text;
		if (typeof values.video === 'string') video = values.video;
		if (typeof values.group === 'string') group = values.group;
	}

	async function save() {
		if (!text.trim() || saving) return;
		const target = group && group !== item.group_id ? group : null;
		try {
			saving = true;
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ content: text, video: video.trim(), ...(target ? { group_id: target } : {}) })
			}));
			const d = await res.json();
			if (!res.ok || !d.item) throw new Error(d?.error ?? 'Failed to save item.');
			drafts.clear('task', item.id);
			onSaved(d.item as TodoItem, Boolean(target));
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to save item.');
		} finally {
			saving = false;
		}
	}
</script>

<div
	class="fixed inset-0 z-50 grid place-items-center bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4"
	role="dialog"
	aria-modal="true"
	aria-label="Edit task"
	tabindex="-1"
	onclick={(e) => { if (e.target === e.currentTarget) onClose(); }}
	onkeydown={(e) => { if (e.key === 'Escape') onClose(); }}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<div class="w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 p-5 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
		<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Edit task</h2>
		<textarea
			bind:this={field}
			rows="3"
			class="mt-3 max-h-[50dvh] min-h-24 w-full resize-none rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-base leading-snug text-stone-800 dark:text-stone-200 outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-stone-400 dark:focus:border-stone-600"
			aria-label="Task text"
			value={text}
			oninput={(e) => { text = e.currentTarget.value; persist(); autosize(); }}
			onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save(); }}
		></textarea>
		<p class="mt-1.5 text-[11px] leading-snug text-stone-400 dark:text-stone-500">Leading (subgroup) moves it inside the list; #tags retag it.</p>
		<label class="mt-3 block text-xs font-medium text-stone-500 dark:text-stone-400" for="edit-task-video">YouTube URL (optional)</label>
		<input
			id="edit-task-video"
			class="mt-1 w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-base text-stone-800 dark:text-stone-200 outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-stone-400 dark:focus:border-stone-600"
			aria-label="YouTube URL"
			value={video}
			oninput={(e) => { video = e.currentTarget.value; persist(); }}
			onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save(); }}
			placeholder="https://www.youtube.com/watch?v=…"
			inputmode="url"
		/>
		{#if groups.length > 1}
			<div class="mt-3">
				<label class="block text-xs font-medium text-stone-500 dark:text-stone-400" for="edit-task-group">Group</label>
				<select
					id="edit-task-group"
					class="mt-1 w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3 py-2.5 text-base text-stone-800 dark:text-stone-200 outline-none focus:border-stone-400 dark:focus:border-stone-600"
					aria-label="Group"
					value={group}
					onchange={(e) => {
						group = (e.currentTarget as HTMLSelectElement).value;
						persist();
					}}
					onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save(); }}
				>
					{#each groups as g (g.id)}
						<option value={g.id}>{g.name}</option>
					{/each}
				</select>
			</div>
		{/if}
		<div class="mt-4 flex justify-end gap-2">
			<button
				type="button"
				class="rounded-full border border-stone-200 dark:border-stone-800 px-4 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
				disabled={saving}
				onclick={onClose}
			>Cancel</button>
			<button
				type="button"
				class="rounded-full bg-stone-900 dark:bg-stone-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 dark:hover:bg-stone-600 disabled:opacity-50"
				disabled={!text.trim() || saving}
				onclick={() => void save()}
			>{saving ? 'Saving…' : 'Save'}</button>
		</div>
	</div>
	{#if conflict}
		<DraftConflictDialog
			title="Draft from another device"
			message="Another device saved a newer draft for this task. Keep your version, or load the other draft?"
			keepLabel="Keep mine"
			otherLabel="Use other draft"
			topmost
			onKeep={() => drafts.keepLocal('task', item.id)}
			onOther={useOtherDraft}
		/>
	{:else if savedChanged}
		<DraftConflictDialog
			title="The task changed elsewhere"
			message="The saved task changed after this draft began. Keep editing your draft, or start from the saved task?"
			keepLabel="Keep my draft"
			otherLabel="Use saved"
			topmost
			onKeep={() => (savedChanged = false)}
			onOther={useSaved}
		/>
	{/if}
</div>
