<script lang="ts">
	import { goto } from '$app/navigation';
	import { fade, fly, slide } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import type { TodoGroup, TodoItem, TodoProgressItem } from '$lib/types';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import CommentModal from '$lib/components/CommentModal.svelte';
	import TaskEditModal from '$lib/components/TaskEditModal.svelte';
	import DraftPill from '$lib/components/DraftPill.svelte';
	import { drafts } from '$lib/drafts.svelte';
	import TaskText from '$lib/components/TaskText.svelte';
	import TagChip from '$lib/components/TagChip.svelte';
	import Kbd from '$lib/components/Kbd.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import FixedBottomBar from '$lib/components/FixedBottomBar.svelte';
	import VideoPill from '$lib/components/VideoPill.svelte';
	import ImagePlus from '@lucide/svelte/icons/image-plus';
import X from '@lucide/svelte/icons/x';
import Siren from '@lucide/svelte/icons/siren';
import { fileToPhotoUrl } from '$lib/stock-photo';
import { loading } from '$lib/loading.svelte';
import { tagColors } from '$lib/tag-colors.svelte';
import { urgentTasks } from '$lib/urgent-tasks.svelte';

	type Props = {
		onError: (msg: string) => void;
		lang?: string;
		widthClass?: string;
		/** Group slug from the route. Null on the In-progress route. */
		slug?: string | null;
		progress?: boolean;
	};
	let {
		onError,
		lang = 'en',
		widthClass = 'max-w-2xl',
		slug = null,
		progress = false
	}: Props = $props();

	const locale = $derived(lang === 'es' ? 'es-ES' : lang === 'pt' ? 'pt-PT' : 'en-US');

	let groups = $state<TodoGroup[]>([]);
	const activeGroup = $derived(slug ? (groups.find((g) => g.slug === slug)?.id ?? null) : null);
	let items = $state<TodoItem[]>([]);
	let newGroup = $state('');
	let addingGroup = $state(false);
	let groupField = $state<HTMLInputElement | null>(null);
	let newItem = $state('');
	let newItemVideo = $state('');
	// The image is resized in the browser and uploaded after the item exists.
	let newItemPhoto = $state<string | null>(null);
	let renaming = $state<string | null>(null);
	let renameText = $state('');
	let renameField = $state<HTMLInputElement | null>(null);
	let editing = $state<TodoItem | null>(null);
	let doneOpen = $state(false);
	let confirmingGroup = $state<TodoGroup | null>(null);
	let confirmingItem = $state<TodoItem | null>(null);
	let confirmingDone = $state<TodoItem | null>(null);
	let addingItem = $state(false);
	let itemField = $state<HTMLTextAreaElement | null>(null);
	const openItems = $derived(items.filter((x) => !x.done));
	const doneItems = $derived(items.filter((x) => x.done));
	const ungrouped = $derived(openItems.filter((x) => !x.subgroup));
	const subgroupNames = $derived([...new Set(openItems.map((x) => x.subgroup).filter(Boolean))]);
	let collapsed = $state<Record<string, boolean>>({});
	const progressView = $derived(progress);
	let progressItems = $state<TodoProgressItem[]>([]);
	let menuGroup = $state<TodoGroup | null>(null);
	let menuItem = $state<TodoItem | null>(null);
	let menuProgressItem = $state<TodoProgressItem | null>(null);
	// Comments live in one modal — the same standard in every list.
	let commenting = $state<TodoItem | TodoProgressItem | null>(null);

	// Add-task shortcut: desktop pointers only. ⌘⇧A on Mac, Ctrl+Shift+A
	// elsewhere — none of these is reserved by browsers or the OS shell.
	const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');
	const canKeyShortcut = typeof matchMedia !== 'undefined' && matchMedia('(hover: hover) and (pointer: fine)').matches;
	const addShortcutKeys = isMac ? ['⌘', '⇧', 'A'] : ['Ctrl', 'Shift', 'A'];

	function handleAddShortcut(e: KeyboardEvent) {
		if (!canKeyShortcut) return;
		if (!activeGroup || progressView) return;
		// Never stack on an open modal of this tab.
		if (addingItem || addingGroup || editing || renaming || menuItem || menuProgressItem || menuGroup || confirmingItem || confirmingGroup || confirmingDone || moveConfirm || commenting) return;
		const t = e.target as HTMLElement | null;
		if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
		if (e.isComposing) return;
		if (e.key.toLowerCase() !== 'a' || !e.shiftKey) return;
		if (isMac ? !e.metaKey || e.altKey : !e.ctrlKey || e.altKey) return;
		e.preventDefault();
		newItem = '';
		newItemVideo = '';
		addingItem = true;
	}

	async function openCommentModal(item: TodoItem | TodoProgressItem) {
		commenting = item;
	}

	async function addTaskComment(item: TodoItem | TodoProgressItem, text: string): Promise<boolean> {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}/comments`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ content: text })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to add comment.');
			items = items.map((x) => (x.id === item.id ? { ...x, commentCount: (x.commentCount ?? 0) + 1 } : x));
			progressItems = progressItems.map((x) => (x.id === item.id ? { ...x, commentCount: (x.commentCount ?? 0) + 1 } : x));
			return true;
		} catch {
			return false;
		}
	}

	async function toggleProgressViewItem(item: TodoItem) {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ done: !item.done })
			}));
			const d = await res.json();
			if (!res.ok || !d.item) throw new Error(d?.error ?? 'Failed to update item.');
			void urgentTasks.load();
			await loadProgress();
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to update item.');
		}
	}

	/** Completing is the only destructive transition; it asks first. */
	function requestDone(item: TodoItem) {
		if (item.done) {
			void (progressView ? toggleProgressViewItem(item) : toggleItem(item));
			return;
		}
		confirmingDone = item;
	}

	function confirmDone() {
		const item = confirmingDone;
		confirmingDone = null;
		if (item) void (progressView ? toggleProgressViewItem(item) : toggleItem(item));
	}

	async function progressProgressViewItem(item: TodoProgressItem) {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ inProgress: !item.inProgress })
			}));
			const d = await res.json();
			if (!res.ok || !d.item) throw new Error(d?.error ?? 'Failed to update item.');
			await loadProgress();
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to update item.');
		}
	}

	async function deleteProgressViewItem(item: TodoProgressItem) {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, { method: 'DELETE' }));
			if (!res.ok) throw new Error('Failed to delete item.');
			drafts.clear('task', item.id);
			confirmingItem = null;
			void urgentTasks.load();
			await loadProgress();
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to delete item.');
		}
	}

	async function loadGroups() {
		try {
			const d = await (await loading.track(fetch('/api/todo/groups'))).json();
			groups = Array.isArray(d.groups) ? d.groups : [];
			await loadProgress();
		} catch {
			onError('Failed to load to-do groups.');
		}
	}

	async function loadProgress() {
		try {
			const d = await (await loading.track(fetch('/api/todo/items?inprogress=only'))).json();
			progressItems = Array.isArray(d.items) ? d.items : [];
		} catch {
			progressItems = [];
		}
	}

	function openProgress() {
		void goto('/admin/todo/progress');
	}

	function openGroup(slug: string) {
		void goto(`/admin/todo/${slug}`);
	}

	async function loadItems(groupId: string) {
		try {
			const d = await (await loading.track(fetch(`/api/todo/groups/${groupId}/items`))).json();
			items = Array.isArray(d.items) ? d.items : [];
		} catch {
			onError('Failed to load to-do items.');
		}
	}

	async function addGroup() {
		if (!newGroup.trim()) return;
		try {
			const res = await loading.track(fetch('/api/todo/groups', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: newGroup })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to add group.');
			newGroup = '';
			addingGroup = false;
			await loadGroups();
			const created = d.group as TodoGroup | undefined;
			if (created) void goto(`/admin/todo/${created.slug}`);
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to add group.');
		}
	}

	async function saveRename(g: TodoGroup) {
		if (!renameText.trim()) {
			renaming = null;
			return;
		}
		try {
			const res = await loading.track(fetch(`/api/todo/groups/${g.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: renameText })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to rename group.');
			renaming = null;
			groups = groups.map((x) => (x.id === g.id ? d.group : x));
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to rename group.');
		}
	}

	async function deleteGroup(g: TodoGroup) {
		try {
			const res = await loading.track(fetch(`/api/todo/groups/${g.id}`, { method: 'DELETE' }));
			if (!res.ok) throw new Error('Failed to delete group.');
			confirmingGroup = null;
			const wasActive = activeGroup === g.id;
			await loadGroups();
			if (wasActive) {
				const next = groups[0];
				void goto(next ? `/admin/todo/${next.slug}` : '/admin/todo/progress');
			}
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to delete group.');
		}
	}

	async function addItem() {
		if (!activeGroup || !newItem.trim()) return;
		try {
			const res = await loading.track(fetch(`/api/todo/groups/${activeGroup}/items`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ content: newItem, video: newItemVideo.trim() })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to add item.');
			let item = d.item as TodoItem;
			const photo = newItemPhoto;
			newItem = '';
			newItemVideo = '';
			newItemPhoto = null;
			addingItem = false;
			items = [...items, item];
			// The item exists now; the image needs its id. A failed upload keeps
			// the task and says so instead of dropping the text too.
			if (photo) {
				try {
					const up = await fetch(`/api/todo/items/${item.id}/photo`, {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify({ photo })
					});
					if (!up.ok) throw new Error();
					const saved = (await up.json()) as { id: string };
					item = { ...item, photoId: saved.id };
					items = items.map((x) => (x.id === item.id ? item : x));
				} catch {
					onError('Task saved, but the image could not be uploaded.');
				}
			}
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to add item.');
		}
	}

	async function pickItemPhoto(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		try {
			newItemPhoto = await fileToPhotoUrl(file);
		} catch {
			onError('Could not read the image.');
		}
	}

	function autosizeItem() {
		if (!itemField) return;
		itemField.style.height = 'auto';
		itemField.style.height = `${itemField.scrollHeight}px`;
	}

	async function toggleItem(item: TodoItem) {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ done: !item.done })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to update item.');
			if (!d.item) throw new Error(d?.error ?? 'The server answered without the item.');
			items = items.map((x) => (x.id === item.id ? d.item : x));
			void urgentTasks.load();
			void loadProgress();
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to update item.');
		}
	}

	async function toggleUrgent(item: TodoItem) {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ urgent: !item.urgent })
			}));
			const d = await res.json();
			if (!res.ok || !d.item) throw new Error(d?.error ?? 'Failed to update urgency.');
			const saved = d.item as TodoItem;
			items = items.map((x) => (x.id === saved.id ? saved : x));
			progressItems = progressItems.map((x) => (x.id === saved.id ? { ...x, ...saved } : x));
			void urgentTasks.load();
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to update urgency.');
		}
	}

	async function progressItem(item: TodoItem) {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ inProgress: !item.inProgress })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to update item.');
			if (!d.item) throw new Error(d?.error ?? 'The server answered without the item.');
			const saved = d.item as TodoItem;
			items = [...items.filter((x) => x.id !== saved.id), saved].sort(
				(a, b) => Number(b.inProgress ?? false) - Number(a.inProgress ?? false) || a.position - b.position
			);
			void loadProgress();
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to update item.');
		}
	}

	function openEdit(item: TodoItem) {
		editing = item;
	}

	async function editSaved(saved: TodoItem, moved: boolean) {
		const previous = editing;
		editing = null;
		if (!previous) return;
		if (moved) {
			// It left the visible list; refresh both views so it shows up in
			// its new place.
			items = items.filter((x) => x.id !== saved.id);
			if (activeGroup) await loadItems(activeGroup);
			void loadProgress();
		} else {
			items = items.map((x) => (x.id === saved.id ? saved : x));
			progressItems = progressItems.map((x) => (x.id === saved.id ? { ...x, ...saved } : x));
		}
	}

	async function deleteItem(item: TodoItem) {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, { method: 'DELETE' }));
			if (!res.ok) throw new Error('Failed to delete item.');
			drafts.clear('task', item.id);
			confirmingItem = null;
			items = items.filter((x) => x.id !== item.id);
			void urgentTasks.load();
			void loadProgress();
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to delete item.');
		}
	}

	async function persistOrder(ids: string[]) {
		if (!activeGroup) return;
		try {
			const res = await loading.track(fetch(`/api/todo/groups/${activeGroup}/items`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ids })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to reorder.');
			items = Array.isArray(d.items) ? d.items : items;
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to reorder.');
		}
	}

	let dragId = $state<string | null>(null);
	let overId = $state<string | null>(null);
	let dragEl: HTMLElement | null = null;
	let suppressClick = false;
	let dropGroupId = $state<string | null>(null);
	let moveConfirm = $state<{ item: TodoItem; group: TodoGroup } | null>(null);
	let gDragId = $state<string | null>(null);
	let gOverId = $state<string | null>(null);
	let gDragEl: HTMLElement | null = null;
	let gPending: { id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> | null; el: HTMLElement } | null = null;
	let pending: { id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> | null; el: HTMLElement } | null = null;

	function clearPending() {
		if (pending?.timer) clearTimeout(pending.timer);
		pending = null;
	}

	function beginDrag(el: HTMLElement, id: string) {
		dragId = id;
		overId = id;
		dragEl = el;
		el.style.touchAction = 'none';
	}

	function markSuppressed() {
		// A commit may end with a click aimed at the row; swallow only that one,
		// briefly, so a later unrelated tap is never eaten.
		suppressClick = true;
		setTimeout(() => (suppressClick = false), 350);
	}

	function endDrag(commit: boolean) {
		if (dragId && commit && dropGroupId && dropGroupId !== activeGroup) {
			const target = groups.find((g) => g.id === dropGroupId);
			const dragged = items.find((x) => x.id === dragId);
			if (target && dragged) {
				markSuppressed();
				moveConfirm = { item: dragged, group: target };
			}
		} else if (dragId && commit && overId && overId !== dragId) {
			const ids = items.map((x) => x.id);
			const from = ids.indexOf(dragId);
			const to = ids.indexOf(overId);
			if (from >= 0 && to >= 0) {
				ids.splice(to, 0, ...ids.splice(from, 1));
				markSuppressed();
				void persistOrder(ids);
			}
		}
		if (pending) {
			pending.el.style.touchAction = '';
			clearPending();
		}
		if (dragEl) {
			dragEl.style.touchAction = '';
			dragEl = null;
		}
		dragId = null;
		overId = null;
		dropGroupId = null;
	}

	function onDown(e: PointerEvent, id: string, immediate = false) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		const el = (e.currentTarget as HTMLElement).closest('li') ?? (e.currentTarget as HTMLElement);
		if (e.pointerType === 'mouse' || immediate) {
			beginDrag(el, id);
			return;
		}
		clearPending();
		const timer = setTimeout(() => {
			if (pending) beginDrag(el, id);
		}, 280);
		pending = { id, x: e.clientX, y: e.clientY, timer, el };
	}

	function onMove(e: PointerEvent) {
		if (pending && !dragId) {
			if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 12) clearPending();
			return;
		}
		if (!dragId) return;
		// Capture only once the pointer moves. Capturing on pointerdown retargets
		// the following click away from buttons, so plain taps stop opening
		// things. A real drag engages capture here and keeps its events.
		if (dragEl) {
			try {
				dragEl.setPointerCapture(e.pointerId);
			} catch {}
		}
		const el = document.elementFromPoint(e.clientX, e.clientY);
		const g = el?.closest?.('[data-group]');
		const gid = g?.getAttribute('data-group');
		dropGroupId = gid && gid !== activeGroup ? gid : null;
		if (dropGroupId) {
			overId = null;
			return;
		}
		const t = el?.closest?.('[data-item]');
		const id = t?.getAttribute('data-item');
		if (id) overId = id;
	}

	function clearGPending() {
		if (gPending?.timer) clearTimeout(gPending.timer);
		gPending = null;
	}

	function endGroupDrag(commit: boolean) {
		clearGPending();
		if (gDragId && commit && gOverId && gOverId !== gDragId) {
			const ids = groups.map((g) => g.id);
			const from = ids.indexOf(gDragId);
			const to = ids.indexOf(gOverId);
			if (from >= 0 && to >= 0) {
				ids.splice(to, 0, ...ids.splice(from, 1));
				markSuppressed();
				void persistGroupOrder(ids);
			}
		}
		if (gPending) {
			gPending.el.style.touchAction = '';
			clearGPending();
		}
		if (gDragEl) {
			gDragEl.style.touchAction = '';
			gDragEl = null;
		}
		gDragId = null;
		gOverId = null;
	}

	function onGroupDown(e: PointerEvent, id: string) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		const el = e.currentTarget as HTMLElement;
		const capture = () => {
			try {
				el.setPointerCapture(e.pointerId);
			} catch {}
		};
		if (e.pointerType === 'mouse') {
			gDragId = id;
			gOverId = id;
			gDragEl = el;
			el.style.touchAction = 'none';
			capture();
			return;
		}
		clearGPending();
		const timer = setTimeout(() => {
			if (gPending) {
				gDragId = id;
				gOverId = id;
				gDragEl = el;
				el.style.touchAction = 'none';
				capture();
			}
		}, 280);
		gPending = { id, x: e.clientX, y: e.clientY, timer, el };
	}

	function onGroupMove(e: PointerEvent) {
		if (gPending && !gDragId) {
			if (Math.hypot(e.clientX - gPending.x, e.clientY - gPending.y) > 12) clearGPending();
			return;
		}
		if (!gDragId) return;
		const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-group]');
		const id = t?.getAttribute('data-group');
		if (id) gOverId = id;
	}

	async function persistGroupOrder(ids: string[]) {
		try {
			const res = await loading.track(fetch('/api/todo/groups', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ids })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to reorder.');
			groups = Array.isArray(d.groups) ? d.groups : groups;
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to reorder.');
		}
	}

	async function moveItemToGroup(item: TodoItem, group: TodoGroup) {
		try {
			const res = await loading.track(fetch(`/api/todo/items/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ group_id: group.id })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to move item.');
			moveConfirm = null;
			if (activeGroup) await loadItems(activeGroup);
			await loadProgress();
		} catch (e) {
			onError((e as Error)?.message ?? 'Failed to move item.');
		}
	}

	$effect(() => {
		void loadGroups();
		void tagColors.load();
	});

	// The route owns the list: changing groups is navigation, not local state.
	$effect(() => {
		const id = activeGroup;
		if (id) void loadItems(id);
		else items = [];
	});

	// Remember the list for `/admin/todo`, which has no list of its own.
	$effect(() => {
		if (typeof document === 'undefined') return;
		const value = progress ? 'progress' : slug;
		if (!value) return;
		document.cookie = `todo-list=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
	});

	$effect(() => {
		if (addingGroup && groupField) groupField.focus();
	});

	$effect(() => {
		if (renaming && renameField) renameField.focus();
	});

	$effect(() => {
		void newItem;
		if (addingItem && itemField) {
			itemField.focus();
			autosizeItem();
		}
	});
</script>

<svelte:window onkeydown={handleAddShortcut} />

{#snippet commentPill(item: TodoItem | TodoProgressItem)}
	<button
		type="button"
		class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] tabular-nums {(item.commentCount ?? 0) > 0 ? 'bg-stone-200 text-stone-600 hover:bg-stone-300 dark:bg-stone-700 dark:text-stone-200 dark:hover:bg-stone-600' : 'bg-stone-100 text-stone-500 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:hover:bg-stone-700'}"
		aria-haspopup="dialog"
		aria-label="Comments on this task"
		onclick={() => void openCommentModal(item)}
	><MessageCircle class="h-3 w-3" /> {(item.commentCount ?? 0)}</button>
{/snippet}

{#snippet itemrow(item: TodoItem)}
				<li
					data-item={item.id}
					class="rounded-2xl border px-3 py-2.5 select-none {item.urgent ? 'border-rose-300/80 bg-rose-50/70 dark:border-rose-900/70 dark:bg-rose-950/30' : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900'} {dragId === item.id ? 'opacity-40' : ''} {dragId && overId === item.id && dragId !== item.id ? 'ring-1 ring-stone-900 dark:ring-stone-100' : ''}"
					style={dragId ? 'touch-action: none' : ''}
					onpointerdown={(e) => onDown(e, item.id)}
					onpointermove={onMove}
					onpointerup={() => endDrag(true)}
					onpointercancel={() => endDrag(false)}
				>
					<div class="flex items-start gap-1.5 sm:items-center">
						<span
							role="button"
							tabindex="0"
							aria-label="Drag to reorder"
							title="Drag to reorder"
							class="sm:mt-0 shrink-0 cursor-grab touch-none text-stone-300 dark:text-stone-600 hover:text-stone-600 dark:hover:text-stone-300 active:cursor-grabbing"
							onpointerdown={(e) => onDown(e, item.id, true)}
							onkeydown={(e) => {
								if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
								e.preventDefault();
								const ids = items.map((x) => x.id);
								const from = ids.indexOf(item.id);
								const to = from + (e.key === 'ArrowUp' ? -1 : 1);
								if (from < 0 || to < 0 || to >= ids.length) return;
								ids.splice(to, 0, ...ids.splice(from, 1));
								void persistOrder(ids);
							}}
						><GripVertical class="h-4 w-4" /></span>
						<button
							type="button"
							role="checkbox"
							aria-checked={item.done}
							aria-label={item.done ? 'Mark not done' : 'Mark done'}
							class="sm:mt-0 grid h-5 w-5 shrink-0 place-items-center rounded-full border {item.done ? 'border-stone-900 dark:border-stone-700 bg-stone-900 dark:bg-stone-700 text-white' : 'border-stone-300 dark:border-stone-700 text-transparent'}"
							onclick={() => requestDone(item)}
						><span class="text-[11px] leading-none">✓</span></button>
						<TaskText
							content={item.content}
							links={item.linkedNotes}
							class="min-w-0 flex-1 text-[15px] text-stone-800 dark:text-stone-200"
							onOpen={() => { if (suppressClick) { suppressClick = false; return; } if (!dragId) void goto(`/admin/todo/task/${item.id}`); }}
						/>
							<!-- sm+: pills share the title line, right-aligned before the ⋮ -->
							<div class="hidden min-w-0 shrink flex-wrap items-center justify-end gap-1 sm:flex">
								{#if item.urgent}
									<span class="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">URGENT</span>
								{/if}
								{#if item.inProgress}
									<span class="shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">In progress</span>
								{/if}
								{#each item.tags as t (t)}
									<TagChip tag={t} />
								{/each}
								{#if drafts.has('task', item.id)}<DraftPill syncing={drafts.syncing('task', item.id)} />{/if}
								{@render commentPill(item)}
							</div>
							<button type="button" aria-label="Item actions" class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-300 dark:text-stone-600 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-600 dark:hover:text-stone-300" onclick={() => (menuItem = item)}><EllipsisVertical class="h-4 w-4" /></button>
					</div>
					{#if item.urgent || item.inProgress || item.tags.length > 0}
						<!-- Mobile: status, tags and the comment count share one row; the
						     pill rides at the bottom-right edge of the card (ml-auto). -->
						<div class="mt-1.5 flex flex-wrap items-start gap-1 pl-12 sm:hidden">
							{#if item.urgent}
								<span class="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">URGENT</span>
							{/if}
							{#if item.inProgress}
								<span class="rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">In progress</span>
							{/if}
							{#each item.tags as t (t)}
								<TagChip tag={t} />
							{/each}
							{#if drafts.has('task', item.id)}<DraftPill syncing={drafts.syncing('task', item.id)} />{/if}
							<div class="ml-auto">{@render commentPill(item)}</div>
						</div>
					{:else}
						<!-- Mobile, bare row: pill alone is right-aligned on its own line. -->
						<div class="mt-1.5 flex justify-end gap-1 sm:hidden">
							{#if item.urgent}
								<span class="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">URGENT</span>
							{/if}
							{#if drafts.has('task', item.id)}<DraftPill syncing={drafts.syncing('task', item.id)} />{/if}
							{@render commentPill(item)}
						</div>
					{/if}
					{#if item.photoId}
						<div class="mt-1.5 pl-12 sm:pl-0">
							<img
								src={`/api/todo/photos/${item.photoId}`}
								alt=""
								loading="lazy"
								class="h-20 w-28 rounded-xl object-cover"
							/>
						</div>
					{/if}
					{#if item.video}
						<div class="mt-1.5 pl-12 text-left sm:pl-0 sm:text-right"><VideoPill id={item.video} /></div>
					{/if}
				</li>
{/snippet}

<div>
	<div class="no-scrollbar -mx-1 mb-4 flex snap-x items-center gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:px-0">
		<button
			type="button"
			aria-label="New group"
			title="New group"
			class="grid h-7 w-7 shrink-0 snap-start place-items-center rounded-full border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-200"
			onclick={() => { newGroup = ''; addingGroup = true; }}
		><Plus class="h-4 w-4" /></button>
		<button
			type="button"
			aria-label="In-progress tasks"
			title="In-progress tasks"
			class="inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium {progressView ? 'border-stone-900 dark:border-stone-700 bg-stone-900 dark:bg-stone-700 text-white' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'}"
			onclick={openProgress}
		><span class="inline-block h-2 w-2 rounded-full bg-amber-500"></span> In progress ({progressItems.length})</button>
		{#each groups as g (g.id)}
			<span
				data-group={g.id}
				class="inline-flex shrink-0 snap-start select-none items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium {activeGroup === g.id && !progressView ? 'border-stone-900 dark:border-stone-700 bg-stone-900 dark:bg-stone-700 text-white' : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'} {gDragId === g.id ? 'opacity-40' : ''} {dropGroupId === g.id || (gDragId && gOverId === g.id && gDragId !== g.id) ? 'ring-1 ring-stone-900 dark:ring-stone-100' : ''}"
				style={gDragId ? 'touch-action: none' : ''}
			>
				<span
					role="button"
					tabindex="0"
					aria-label="Drag to reorder {g.name}"
					title="Drag to reorder"
					class="cursor-grab touch-none text-stone-300 dark:text-stone-600 hover:text-stone-600 dark:hover:text-stone-300 active:cursor-grabbing {activeGroup === g.id && !progressView ? 'text-stone-400 dark:text-stone-500' : ''}"
					onpointerdown={(e) => onGroupDown(e, g.id)}
					onpointermove={onGroupMove}
					onpointerup={() => endGroupDrag(true)}
					onpointercancel={() => endGroupDrag(false)}
					onkeydown={(e) => {
						if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
						else if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
						else {
							e.preventDefault();
							const ids = groups.map((x) => x.id);
							const from = ids.indexOf(g.id);
							const to = from + (e.key === 'ArrowLeft' ? -1 : 1);
							if (from < 0 || to < 0 || to >= ids.length) return;
							ids.splice(to, 0, ...ids.splice(from, 1));
							void persistGroupOrder(ids);
						}
					}}
				><GripVertical class="h-3.5 w-3.5" /></span>
				<button type="button" onclick={() => { if (suppressClick) { suppressClick = false; return; } openGroup(g.slug); }}>{g.name}</button>
				<button type="button" aria-label="Group actions" class="opacity-60 hover:opacity-100" onclick={() => (menuGroup = g)}><EllipsisVertical class="h-3.5 w-3.5" /></button>
			</span>
		{/each}
	</div>

	{#if progressView}
		{#if progressItems.length === 0}
			<p class="rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 px-4 py-8 text-center text-sm text-stone-500 dark:text-stone-400">Nothing in progress.</p>
		{:else}
			<ul class="space-y-2">
				{#each progressItems as item (item.id)}
					<li class="rounded-2xl border px-3 py-2.5 {item.urgent ? 'border-rose-300/80 bg-rose-50/70 dark:border-rose-900/70 dark:bg-rose-950/30' : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900'}">
						<div class="flex items-start gap-1.5 sm:items-center">
							<button
								type="button"
								role="checkbox"
								aria-checked={item.done}
								aria-label={item.done ? 'Mark not done' : 'Mark done'}
								class="sm:mt-0 grid h-5 w-5 shrink-0 place-items-center rounded-full border {item.done ? 'border-stone-900 dark:border-stone-700 bg-stone-900 dark:bg-stone-700 text-white' : 'border-stone-300 dark:border-stone-700 text-transparent'}"
								onclick={() => requestDone(item)}
							><span class="text-[11px] leading-none">✓</span></button>
							<TaskText
								content={item.content}
								links={item.linkedNotes}
								class="min-w-0 flex-1 text-[15px] {item.done ? 'text-stone-400 dark:text-stone-500 line-through' : 'text-stone-800 dark:text-stone-200'}"
								onOpen={() => void goto(`/admin/todo/task/${item.id}`)}
							/>
							<!-- sm+: group, status and tags share the title line, right-aligned before the ⋮ -->
							<div class="hidden min-w-0 shrink flex-wrap items-center justify-end gap-1 sm:flex">
								{#if item.urgent}
									<span class="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">URGENT</span>
								{/if}
								<span class="shrink-0 rounded-full bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-[11px] text-stone-500 dark:text-stone-400">{item.groupName}</span>
								<span class="inline-block shrink-0 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">In progress</span>
								{#each item.tags as t (t)}
									<TagChip tag={t} />
								{/each}
								{#if drafts.has('task', item.id)}<DraftPill syncing={drafts.syncing('task', item.id)} />{/if}
								{@render commentPill(item)}
							</div>
							<button type="button" aria-label="Item actions" class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-300 dark:text-stone-600 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-600 dark:hover:text-stone-300" onclick={() => (menuProgressItem = item)}><EllipsisVertical class="h-4 w-4" /></button>
						</div>
						<div class="mt-1.5 flex flex-wrap items-center gap-1 pl-12 sm:hidden">
							{#if item.urgent}
								<span class="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">URGENT</span>
							{/if}
							<span class="rounded-full bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-[11px] text-stone-500 dark:text-stone-400">{item.groupName}</span>
							<span class="inline-block rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">In progress</span>
							{#each item.tags as t (t)}
								<TagChip tag={t} />
							{/each}
							{#if drafts.has('task', item.id)}<DraftPill syncing={drafts.syncing('task', item.id)} />{/if}
							<div class="ml-auto">{@render commentPill(item)}</div>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	{:else if activeGroup}
		<ul class="space-y-2">
			{#each ungrouped as item (item.id)}{@render itemrow(item)}{/each}
		</ul>
		{#each subgroupNames as sg (sg)}
			{@const sgItems = openItems.filter((x) => x.subgroup === sg)}
			<div class="mt-3">
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-full border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3 py-1 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					aria-expanded={!collapsed[sg]}
					onclick={() => (collapsed[sg] = !collapsed[sg])}
				><ChevronDown class="h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none {collapsed[sg] ? '-rotate-90' : ''}" /> {sg} ({sgItems.length})</button>
				{#if !collapsed[sg]}
					<ul class="mt-2 space-y-2" transition:slide={{ duration: motionMs(180) }}>
						{#each sgItems as item (item.id)}{@render itemrow(item)}{/each}
					</ul>
				{/if}
			</div>
		{/each}
		{#if openItems.length === 0 && doneItems.length === 0}
			<p class="rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 px-4 py-8 text-center text-sm text-stone-500 dark:text-stone-400">Nothing here yet.</p>
		{/if}

		{#if doneItems.length > 0}
			<div class="mt-4">
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-full border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3 py-1 text-xs font-medium text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
					aria-expanded={doneOpen}
					onclick={() => (doneOpen = !doneOpen)}
				><span aria-hidden="true">{doneOpen ? '▾' : '▸'}</span> Done ({doneItems.length})</button>
				{#if doneOpen}
					<ul class="mt-2 space-y-2" transition:slide={{ duration: motionMs(180) }}>
						{#each doneItems as item (item.id)}
							<li class="rounded-2xl border border-stone-200/70 dark:border-stone-800/70 bg-white/70 dark:bg-stone-900/70 px-3 py-2.5">
								<div class="flex items-start gap-1.5 sm:items-center">
									<button
										type="button"
										role="checkbox"
										aria-checked={true}
										aria-label="Mark not done"
										class="sm:mt-0 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-stone-900 dark:border-stone-700 bg-stone-900 dark:bg-stone-700 text-white"
										onclick={() => void toggleItem(item)}
									><span class="text-[11px] leading-none">✓</span></button>
									<TaskText
										content={item.content}
										links={item.linkedNotes}
										class="min-w-0 flex-1 text-[15px] text-stone-400 dark:text-stone-500 line-through"
										onOpen={() => void goto(`/admin/todo/task/${item.id}`)}
									/>
									<button type="button" aria-label="Item actions" class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-300 dark:text-stone-600 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-600 dark:hover:text-stone-300" onclick={() => (menuItem = item)}><EllipsisVertical class="h-4 w-4" /></button>
								</div>
								{#if item.done_at}
									<p class="mt-1 pl-12 text-[11px] tabular-nums text-stone-400 dark:text-stone-500">
										done {new Date(item.done_at).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}
									</p>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}
	{:else if groups.length === 0}
		<p class="rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 px-4 py-10 text-center text-sm text-stone-500 dark:text-stone-400">Create a group to start your first list.</p>
	{/if}
</div>

{#if menuProgressItem}
	{@const pm = menuProgressItem}
	<div
		class="fixed inset-0 z-50 grid place-items-end bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4 sm:place-items-center"
		role="dialog"
		aria-modal="true"
		aria-label="Item actions"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) menuProgressItem = null; }}
		onkeydown={(e) => { if (e.key === 'Escape') menuProgressItem = null; }}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<div class="w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 p-2 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
			<div class="px-3.5 pb-2 pt-3">
				<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Item actions</h2>
				<p class="mt-0.5 line-clamp-2 text-xs text-stone-500 dark:text-stone-400">{pm.content}</p>
			</div>
			<div class="flex flex-col">
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { const item = menuProgressItem; menuProgressItem = null; if (item) void goto(`/admin/todo/task/${item.id}`); }}
				>Open details</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
					onclick={() => { const item = menuProgressItem; menuProgressItem = null; if (item) void toggleUrgent(item); }}
				><Siren class="h-4 w-4" />{pm.urgent ? 'Remove urgent' : 'Mark urgent'}</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { const item = menuProgressItem; menuProgressItem = null; if (item) requestDone(item); }}
				>{pm.done ? 'Mark not done' : 'Mark done'}</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { const item = menuProgressItem; menuProgressItem = null; if (item) void progressProgressViewItem(item); }}
				>{pm.inProgress ? 'Mark as not in progress' : 'Mark in progress'}</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
					onclick={() => { const item = menuProgressItem; menuProgressItem = null; if (item) void deleteProgressViewItem(item); }}
				>Delete</button>
			</div>
		</div>
	</div>
{/if}

{#if menuItem}
	{@const m = menuItem}
	<div
		class="fixed inset-0 z-50 grid place-items-end bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4 sm:place-items-center"
		role="dialog"
		aria-modal="true"
		aria-label="Item actions"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) menuItem = null; }}
		onkeydown={(e) => { if (e.key === 'Escape') menuItem = null; }}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<div class="w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 p-2 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
			<div class="px-3.5 pb-2 pt-3">
				<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Item actions</h2>
				<p class="mt-0.5 line-clamp-2 text-xs text-stone-500 dark:text-stone-400">{m.content}</p>
			</div>
			<div class="flex flex-col">
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { const item = menuItem; menuItem = null; if (item) void goto(`/admin/todo/task/${item.id}`); }}
				>Open details</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
					onclick={() => { const item = menuItem; menuItem = null; if (item) void toggleUrgent(item); }}
				><Siren class="h-4 w-4" />{m.urgent ? 'Remove urgent' : 'Mark urgent'}</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { const item = menuItem; menuItem = null; if (item) requestDone(item); }}
				>{m.done ? 'Mark not done' : 'Mark done'}</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { const item = menuItem; menuItem = null; if (item) void progressItem(item); }}
				>{m.inProgress ? 'Mark as not in progress' : 'Mark in progress'}</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { const item = menuItem; menuItem = null; if (item) openEdit(item); }}
				>Edit</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
					onclick={() => { const item = menuItem; menuItem = null; if (item) confirmingItem = item; }}
				>Delete</button>
			</div>
		</div>
	</div>
{/if}

{#if menuGroup}
	{@const g = menuGroup}
	<div
		class="fixed inset-0 z-50 grid place-items-end bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4 sm:place-items-center"
		role="dialog"
		aria-modal="true"
		aria-label="Group actions"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) menuGroup = null; }}
		onkeydown={(e) => { if (e.key === 'Escape') menuGroup = null; }}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<div class="w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 p-2 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
			<div class="px-3.5 pb-2 pt-3">
				<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Group actions</h2>
				<p class="mt-0.5 line-clamp-2 text-xs text-stone-500 dark:text-stone-400">{g.name}</p>
			</div>
			<div class="flex flex-col">
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { const grp = menuGroup; menuGroup = null; if (grp) { renaming = grp.id; renameText = grp.name; } }}
				>Rename</button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
					onclick={() => { const grp = menuGroup; menuGroup = null; if (grp) confirmingGroup = grp; }}
				>Delete</button>
			</div>
		</div>
	</div>
{/if}

{#if addingGroup}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4"
		role="dialog"
		aria-modal="true"
		aria-label="New group"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) addingGroup = false; }}
		onkeydown={(e) => { if (e.key === 'Escape') addingGroup = false; }}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<div class="w-full max-w-xs rounded-2xl bg-white dark:bg-stone-900 p-5 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
			<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">New group</h2>
			<input
				bind:this={groupField}
				class="mt-3 w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-base text-stone-800 dark:text-stone-200 outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-stone-400 dark:focus:border-stone-600"
				placeholder="Group name…"
				aria-label="Group name"
				value={newGroup}
				oninput={(e) => (newGroup = e.currentTarget.value)}
				onkeydown={(e) => { if (e.key === 'Enter') void addGroup(); }}
			/>
			<div class="mt-4 flex justify-end gap-2">
				<button
					type="button"
					class="rounded-full border border-stone-200 dark:border-stone-800 px-4 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => (addingGroup = false)}
				>Cancel</button>
				<button
					type="button"
					class="rounded-full bg-stone-900 dark:bg-stone-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 dark:hover:bg-stone-600"
					onclick={() => void addGroup()}
				>Create</button>
			</div>
		</div>
	</div>
{/if}

{#if editing}
	<TaskEditModal
		item={editing}
		{groups}
		onSaved={(saved, moved) => void editSaved(saved, moved)}
		onClose={() => (editing = null)}
		{onError}
	/>
{/if}

{#if renaming}
	{@const rg = groups.find((x) => x.id === renaming)}
	{#if rg}
		<div
			class="fixed inset-0 z-50 grid place-items-center bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4"
			role="dialog"
			aria-modal="true"
			aria-label="Rename group"
			tabindex="-1"
			onclick={(e) => { if (e.target === e.currentTarget) renaming = null; }}
			onkeydown={(e) => { if (e.key === 'Escape') renaming = null; }}
			transition:fade={{ duration: motionMs(BACKDROP_MS) }}
		>
			<div class="w-full max-w-xs rounded-2xl bg-white dark:bg-stone-900 p-5 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
				<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Rename group</h2>
				<input
					bind:this={renameField}
					class="mt-3 w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-base text-stone-800 dark:text-stone-200 outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-stone-400 dark:focus:border-stone-600"
					aria-label="Group name"
					value={renameText}
					oninput={(e) => (renameText = e.currentTarget.value)}
					onkeydown={(e) => { if (e.key === 'Enter') void saveRename(rg); }}
				/>
				<div class="mt-4 flex justify-end gap-2">
					<button
						type="button"
						class="rounded-full border border-stone-200 dark:border-stone-800 px-4 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
						onclick={() => (renaming = null)}
					>Cancel</button>
					<button
						type="button"
						class="rounded-full bg-stone-900 dark:bg-stone-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 dark:hover:bg-stone-600 disabled:opacity-50"
						disabled={!renameText.trim()}
						onclick={() => void saveRename(rg)}
					>Save</button>
				</div>
			</div>
		</div>
	{/if}
{/if}

{#if moveConfirm}
	{@const mc = moveConfirm}
	<ConfirmDialog
		title="Move this task?"
		message="{mc.item.content} will move to {mc.group.name}, at the end of its list. Tags and comments move with it."
		confirmLabel="Move task"
		cancelLabel="Cancel"
		confirmTone="default"
		onConfirm={() => void moveItemToGroup(mc.item, mc.group)}
		onCancel={() => (moveConfirm = null)}
	/>
{/if}

{#if commenting}
	{@const t = commenting}
	<CommentModal
		onSubmit={(text) => addTaskComment(t, text)}
		onClose={() => (commenting = null)}
	/>
{/if}

{#if confirmingDone}
	{@const done = confirmingDone}
	<ConfirmDialog
		title="Mark task as done?"
		message="{done.content} will move to Done. You can unmark it later."
		confirmLabel="Mark done"
		cancelLabel="Cancel"
		confirmTone="success"
		onConfirm={confirmDone}
		onCancel={() => (confirmingDone = null)}
	/>
{/if}

{#if confirmingItem}
	<ConfirmDialog
		title="Delete this item?"
		message="{confirmingItem.content} will be permanently removed. This cannot be undone."
		confirmLabel="Delete item"
		cancelLabel="Cancel"
		confirmTone="danger"
		onConfirm={() => { const item = confirmingItem; if (item) void deleteItem(item); }}
		onCancel={() => (confirmingItem = null)}
	/>
{/if}

{#if confirmingGroup}
	<ConfirmDialog
		title="Delete this group?"
		message="{confirmingGroup.name} and all its items will be deleted. This cannot be undone."
		confirmLabel="Delete group"
		cancelLabel="Cancel"
		confirmTone="danger"
		onConfirm={() => { const g = confirmingGroup; confirmingGroup = null; if (g) void deleteGroup(g); }}
		onCancel={() => (confirmingGroup = null)}
	/>
{/if}

{#if activeGroup && !progressView}
	<FixedBottomBar {widthClass}>
		<button
			type="button"
			class="flex min-h-11 w-full flex-1 items-center justify-center gap-1.5 rounded-full bg-stone-900 dark:bg-stone-700 px-4 py-2 text-sm font-medium whitespace-nowrap text-white"
			onclick={() => { newItem = ''; newItemVideo = ''; newItemPhoto = null; addingItem = true; }}
			aria-keyshortcuts={isMac ? 'Meta+Shift+A' : 'Control+Shift+A'}
		><Plus class="h-4 w-4" /> Add<Kbd keys={addShortcutKeys} tone="dark" /></button>
	</FixedBottomBar>
{/if}

{#if addingItem}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-stone-900/40 dark:bg-black/60 backdrop-blur-md p-4"
		role="dialog"
		aria-modal="true"
		aria-label="New task"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) addingItem = false; }}
		onkeydown={(e) => { if (e.key === 'Escape') addingItem = false; }}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<div class="w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 p-5 shadow-xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
			<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">New task</h2>
			<textarea
				bind:this={itemField}
				rows="3"
				class="mt-3 max-h-[50dvh] min-h-24 w-full resize-none rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-base leading-snug text-stone-800 dark:text-stone-200 outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-stone-400 dark:focus:border-stone-600"
				placeholder="Describe the task… (#tags work anywhere)"
				aria-label="Task text"
				value={newItem}
				oninput={(e) => { newItem = e.currentTarget.value; autosizeItem(); }}
				onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void addItem(); }}
			></textarea>
			<label class="mt-3 block text-xs font-medium text-stone-500 dark:text-stone-400" for="new-task-video">YouTube URL (optional)</label>
			<input
				id="new-task-video"
				class="mt-1 w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 text-base text-stone-800 dark:text-stone-200 outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-stone-400 dark:focus:border-stone-600"
				aria-label="YouTube URL"
				value={newItemVideo}
				oninput={(e) => (newItemVideo = e.currentTarget.value)}
				onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void addItem(); }}
				placeholder="https://www.youtube.com/watch?v=…"
				inputmode="url"
			/>
			<div class="mt-3">
				<span class="block text-xs font-medium text-stone-500 dark:text-stone-400">Image (optional)</span>
				{#if newItemPhoto}
					<div class="mt-1 flex items-start gap-2">
						<img src={newItemPhoto} alt="" class="h-20 w-28 rounded-xl object-cover" />
						<button
							type="button"
							class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-stone-400 dark:text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-rose-600 dark:hover:text-rose-400"
							aria-label="Remove task image"
							onclick={() => (newItemPhoto = null)}
						><X class="h-4 w-4" /></button>
					</div>
				{:else}
					<label class="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 dark:border-stone-800 px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800">
						<ImagePlus class="h-3.5 w-3.5" /> Choose image
						<input type="file" accept="image/*" class="sr-only" onchange={pickItemPhoto} />
					</label>
				{/if}
			</div>
			<div class="mt-4 flex justify-end gap-2">
				<button
					type="button"
					class="rounded-full border border-stone-200 dark:border-stone-800 px-4 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
					onclick={() => { addingItem = false; newItemPhoto = null; }}
				>Cancel</button>
				<button
					type="button"
					class="rounded-full bg-stone-900 dark:bg-stone-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 dark:hover:bg-stone-600 disabled:opacity-50"
					disabled={!newItem.trim()}
					onclick={() => void addItem()}
				>Create</button>
			</div>
		</div>
	</div>
{/if}
