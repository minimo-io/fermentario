<script lang="ts">
	import { slide } from 'svelte/transition';
	import { motionMs } from '$lib/motion';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Check from '@lucide/svelte/icons/check';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import CollapsibleSection from '$lib/components/CollapsibleSection.svelte';
	import CommentItem from '$lib/components/CommentItem.svelte';
	import CommentModal from '$lib/components/CommentModal.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { showToast } from '$lib/toast.svelte';

	let { adding = $bindable(false) }: { adding?: boolean } = $props();
	type Bookmark = { id: string; url: string; title: string; description: string; favicon: string; is_read: number; comment_count: number };
	type Comment = { id: string; content: string; created_at: number; pinned: number };
	let bookmarks = $state<Bookmark[]>([]);
	let url = $state('');
	let title = $state('');
	let description = $state('');
	let favicon = $state('');
	let metadataState = $state('');
	let saving = $state(false);
	let metadataTimer: ReturnType<typeof setTimeout>;
	let metadataSequence = 0;
	let expanded = $state<string | null>(null);
	let comments = $state<Comment[]>([]);
	let commentTarget = $state<Bookmark | null>(null);
	let editing = $state<Comment | null>(null);
	let deletingBookmark = $state<Bookmark | null>(null);
	let deletingComment = $state<Comment | null>(null);
	let metadataPending = $state<Record<string, boolean>>({});
	let metadataFailed = $state<Record<string, boolean>>({});
	const metadataAttempted = new Set<string>();

	async function completeMetadata(b: Bookmark) {
		if (metadataPending[b.id]) return;
		metadataAttempted.add(b.id);
		metadataPending = { ...metadataPending, [b.id]: true };
		metadataFailed = { ...metadataFailed, [b.id]: false };
		try {
			const res = await fetch('/api/bookmarks/metadata', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: b.url }) });
			if (!res.ok) throw new Error();
			const metadata = await res.json();
			const saved = await fetch(`/api/bookmarks/${b.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ metadata: { ...metadata, url: b.url } }) });
			if (!saved.ok) {
				// A deleted bookmark must not be recreated.
				if (saved.status === 404) return;
				throw new Error();
			}
			await load();
		} catch {
			metadataFailed = { ...metadataFailed, [b.id]: true };
		} finally {
			metadataPending = { ...metadataPending, [b.id]: false };
		}
	}

	async function load() {
		try {
			const res = await fetch('/api/bookmarks');
			if (!res.ok) throw new Error();
			bookmarks = (await res.json()).bookmarks;
			for (const bookmark of bookmarks) {
				if ((!bookmark.title || !bookmark.description || !bookmark.favicon) && !metadataAttempted.has(bookmark.id)) {
					void completeMetadata(bookmark);
				}
			}
		} catch { showToast('Could not load bookmarks.'); }
	}
	$effect(() => { void load(); });

	function lookup() {
		clearTimeout(metadataTimer);
		const sequence = ++metadataSequence;
		title = ''; description = ''; favicon = ''; metadataState = '';
		let parsed: URL;
		try { parsed = new URL(url); } catch { return; }
		if (!['http:', 'https:'].includes(parsed.protocol)) return;
		metadataState = 'Loading page details…';
		metadataTimer = setTimeout(async () => {
			try {
				const res = await fetch('/api/bookmarks/metadata', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: parsed.href }) });
				const data = await res.json();
				if (sequence !== metadataSequence) return;
				if (!res.ok) throw new Error();
				title ||= data.title; description ||= data.description; favicon ||= data.favicon;
				metadataState = '';
			} catch { if (sequence === metadataSequence) metadataState = 'Could not load page details. You can still save the URL.'; }
		}, 400);
	}

	async function save() {
		if (saving) return;
		saving = true;
		try {
			const res = await fetch('/api/bookmarks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, title, description, favicon }) });
			const data = await res.json();
			if (!res.ok) throw new Error(data.error);
			metadataSequence++; clearTimeout(metadataTimer);
			adding = false; url = ''; title = ''; description = ''; favicon = ''; metadataState = '';
			await load();
		} catch (e) { showToast((e as Error).message || 'Could not save bookmark.'); }
		finally { saving = false; }
	}
	async function toggleRead(b: Bookmark) {
		const res = await fetch(`/api/bookmarks/${b.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ read: !b.is_read }) });
		if (res.ok) await load(); else showToast('Could not update bookmark.');
	}
	async function remove(b: Bookmark) {
		const res = await fetch(`/api/bookmarks/${b.id}`, { method: 'DELETE' });
		if (res.ok) { if (expanded === b.id) expanded = null; await load(); }
		else showToast('Could not delete bookmark.');
	}
	async function loadComments(b: Bookmark) {
		const res = await fetch(`/api/bookmarks/${b.id}/comments`);
		if (res.ok) comments = (await res.json()).comments;
		else showToast('Could not load comments.');
	}
	async function toggleComments(b: Bookmark) {
		if (expanded === b.id) { expanded = null; return; }
		expanded = b.id; comments = [];
		await loadComments(b);
	}
	async function submitComment(text: string): Promise<boolean> {
		if (!commentTarget) return false;
		const b = commentTarget;
		const endpoint = `/api/bookmarks/${b.id}/comments${editing ? `/${editing.id}` : ''}`;
		try {
			const res = await fetch(endpoint, { method: editing ? 'PATCH' : 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: text }) });
			if (!res.ok) return false;
			await loadComments(b); await load();
			return true;
		} catch { return false; }
	}
	async function pinComment(b: Bookmark, c: Comment) {
		const res = await fetch(`/api/bookmarks/${b.id}/comments/${c.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pinned: !c.pinned }) });
		if (res.ok) await loadComments(b); else showToast('Could not update comment.');
	}
	async function removeComment(c: Comment) {
		const b = bookmarks.find((item) => item.id === expanded);
		if (!b) return;
		const res = await fetch(`/api/bookmarks/${b.id}/comments/${c.id}`, { method: 'DELETE' });
		if (res.ok) {
			await loadComments(b);
			if (comments.length === 0) expanded = null;
			await load();
		} else showToast('Could not delete comment.');
	}
</script>

<div class="mb-5">
	<h2 class="mb-2 text-xs font-medium uppercase tracking-widest text-stone-400 dark:text-stone-500">Reading list</h2>
	{#each [false, true] as read}
		{@const items = bookmarks.filter((b) => Boolean(b.is_read) === read)}
		{#if items.length}
			<div class="mt-3">
			<CollapsibleSection label={read ? 'Read' : 'Pending reading'} storageKey={read ? 'ferm:library-read-collapsed' : 'ferm:library-pending-collapsed'}>
			<ul class="space-y-2">
				{#each items as b (b.id)}
					<li class="rounded-2xl border border-stone-200 bg-white px-4 py-2.5 dark:border-stone-800 dark:bg-stone-900">
						<div class="flex items-center gap-2">
							{#if b.favicon}<img src={b.favicon} alt="" class="h-4 w-4 shrink-0" referrerpolicy="no-referrer" />{/if}
							<div class="min-w-0 flex-1">
								<a href={b.url} target="_blank" rel="noopener noreferrer" class="block truncate text-[15px] font-medium text-stone-800 hover:underline dark:text-stone-200">{b.title || b.url}</a>
								{#if b.description}<p class="truncate text-xs text-stone-400 dark:text-stone-500">{b.description}</p>{/if}
								{#if metadataPending[b.id]}<p class="text-xs text-stone-400" role="status">Loading page details…</p>
								{:else if metadataFailed[b.id]}<button type="button" class="text-xs text-stone-500 underline" onclick={() => void completeMetadata(b)}>Retry page details</button>{/if}
							</div>
							<button type="button" class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] tabular-nums {b.comment_count > 0 ? 'bg-stone-200 text-stone-600 hover:bg-stone-300 dark:bg-stone-700 dark:text-stone-200 dark:hover:bg-stone-600' : 'bg-stone-100 text-stone-500 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:hover:bg-stone-700'}" aria-haspopup="dialog" aria-label="Add comment to this bookmark" onclick={() => { commentTarget = b; editing = null; }}><MessageCircle class="h-3 w-3" /> {b.comment_count}</button>
							{#if b.comment_count > 0}
								<button type="button" class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800" aria-expanded={expanded === b.id} aria-label={expanded === b.id ? 'Hide comments' : 'Show comments'} onclick={() => void toggleComments(b)}><ChevronDown class="h-4 w-4 transition-transform duration-200 motion-reduce:transition-none {expanded === b.id ? '' : '-rotate-90'}" /></button>
							{/if}
							<button type="button" class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label={read ? 'Mark unread' : 'Mark read'} title={read ? 'Mark unread' : 'Mark read'} onclick={() => void toggleRead(b)}>{#if read}<RotateCcw class="h-4 w-4" />{:else}<Check class="h-4 w-4" />{/if}</button>
							<button type="button" class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-rose-600 dark:hover:bg-stone-800" aria-label="Delete bookmark" onclick={() => (deletingBookmark = b)}><Trash2 class="h-4 w-4" /></button>
						</div>
						{#if expanded === b.id}
							<div class="mt-3" transition:slide={{ duration: motionMs(180) }}>
								<ul class="space-y-2">
									{#each comments as c (c.id)}
										<CommentItem id={c.id} content={c.content} date={new Date(c.created_at).toLocaleDateString()} pinned={Boolean(c.pinned)}
											onPin={() => void pinComment(b, c)} onEdit={() => { commentTarget = b; editing = c; }} onDelete={() => (deletingComment = c)} />
									{/each}
								</ul>
								<button type="button" class="mt-2 text-xs font-medium text-stone-600 dark:text-stone-300" onclick={() => { commentTarget = b; editing = null; }}>Add comment</button>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			</CollapsibleSection>
			</div>
		{/if}
	{/each}
	{#if bookmarks.length === 0}<p class="text-sm text-stone-400">No bookmarks yet.</p>{/if}
</div>

{#if adding}
	<div class="fixed inset-0 z-50 grid place-items-center bg-stone-900/40 p-4 backdrop-blur-md" role="presentation">
		<form class="w-full max-w-sm space-y-3 rounded-2xl bg-white p-4 dark:bg-stone-900" onsubmit={(e) => { e.preventDefault(); void save(); }}>
			<h2 class="text-sm font-semibold">Add bookmark</h2>
			<label class="block text-xs">URL<input class="mt-1 w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-sm dark:border-stone-700" type="url" required bind:value={url} oninput={lookup} placeholder="https://…" /></label>
			{#if metadataState}<p class="text-xs text-stone-500" role="status">{metadataState}</p>{/if}
			<label class="block text-xs">Title<input class="mt-1 w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-sm dark:border-stone-700" bind:value={title} /></label>
			<label class="block text-xs">Description<textarea class="mt-1 w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-sm dark:border-stone-700" bind:value={description}></textarea></label>
			<div class="flex justify-end gap-2"><button type="button" class="px-3 py-2 text-sm" onclick={() => { adding = false; metadataSequence++; clearTimeout(metadataTimer); }}>Cancel</button><button class="rounded-full bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-50" disabled={saving}>Save</button></div>
		</form>
	</div>
{/if}
{#if commentTarget}
	<CommentModal initial={editing?.content ?? ''} title={editing ? 'Edit comment' : 'Add comment'} submitLabel={editing ? 'Save' : 'Add'} onSubmit={submitComment} onClose={() => { commentTarget = null; editing = null; }} />
{/if}
{#if deletingBookmark}
	<ConfirmDialog title="Delete bookmark?" message="This removes the bookmark and its comments from the journal." confirmLabel="Delete" confirmTone="danger" onConfirm={() => { const b = deletingBookmark; deletingBookmark = null; if (b) void remove(b); }} onCancel={() => (deletingBookmark = null)} />
{/if}
{#if deletingComment}
	<ConfirmDialog title="Delete comment?" message="This removes the comment from the journal." confirmLabel="Delete" confirmTone="danger" onConfirm={() => { const c = deletingComment; deletingComment = null; if (c) void removeComment(c); }} onCancel={() => (deletingComment = null)} />
{/if}
