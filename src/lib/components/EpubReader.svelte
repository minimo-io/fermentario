<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import List from '@lucide/svelte/icons/list';
	import Search from '@lucide/svelte/icons/search';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import Minimize2 from '@lucide/svelte/icons/minimize-2';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import X from '@lucide/svelte/icons/x';
	import Kbd from '$lib/components/Kbd.svelte';
	import { miniApps } from '$lib/mini-apps.svelte';
	import { ACTION_MENU_KEYS, runActionMenuShortcut } from '$lib/shortcuts';
	import type { Book, BookNote, BookNotesPage } from '$lib/types';

	// A minimal EPUB reader built on epub.js. The engine runs client-only
	// (dynamic import): it unzips the stored ArrayBuffer and lays out inside
	// an iframe. The journal keeps the bytes, the last position and the
	// highlights; text size is a device preference in localStorage.
	//
	// Chrome is hidden by default OFF: the only fixed UI is the top row and
	// the bottom corner arrows, and a tap on the page (or the eye button)
	// toggles them for distraction-free reading. The selection toolbar, the
	// note editor and the drawers are independent of that state.
	type Props = {
		book: Book;
		notesPage: BookNotesPage;
		onError: (msg: string) => void;
	};
	let { book, notesPage, onError }: Props = $props();

	// svelte-ignore state_referenced_locally — the page remounts per book;
	// seeding from the props is the intent.
	let notes = $state<BookNote[]>(notesPage.notes);
	// svelte-ignore state_referenced_locally
	let notesHasMore = $state(!!notesPage.hasMore);
	// svelte-ignore state_referenced_locally
	let notesCursor = $state(notesPage.nextCursor);
	// svelte-ignore state_referenced_locally
	let notesTotal = $state(notesPage.total ?? notes.length);
	// Every mark in the book, independent of the drawer's 50-per-page list.
	// The rail uses the whole set to plot positions across the book.
	let bookMarks = $state<BookNote[]>([]);
	const drawnIds = new Set<string>();
	const deletedMarkIds = new Set<string>();
	let loadingNotes = $state(false);
	let notesSentinel = $state<HTMLDivElement | null>(null);
	let notesScroll = $state<HTMLDivElement | null>(null);
	let locationsReady = $state(false);
	let spineCount = $state(0);
	let alive = true;
	let notesDrainTask = 0;

	type BookMarkKind = 'highlight' | 'note' | 'question';
	function markKind(n: BookNote): BookMarkKind {
		if (n.color === 'violet') return 'question';
		if (n.color === 'orange' || n.note.trim()) return 'note';
		return 'highlight';
	}
	function markLabel(kind: BookMarkKind): string {
		return kind === 'question' ? 'Question' : kind === 'note' ? 'Note' : 'Highlight';
	}
	function markFill(kind: BookMarkKind): string {
		return kind === 'question' ? '#8b5cf6' : kind === 'note' ? '#fb923c' : '#fbbf24';
	}
	function markDotClass(kind: BookMarkKind): string {
		return kind === 'question' ? 'bg-violet-500' : kind === 'note' ? 'bg-orange-400' : 'bg-amber-400';
	}

	/** Whole-book position (0..1) for a mark. Uses the generated locations
	 *  once ready and falls back to the spine section index while generating. */
	function markFraction(cfi: string): number {
		try {
			if (locationsReady && epubBook?.locations) {
				const p = epubBook.locations.percentageFromCfi(cfi);
				if (typeof p === 'number' && Number.isFinite(p)) return Math.min(1, Math.max(0, p));
			}
			if (EpubCFICtor && spineCount > 0) {
				const parsed = new (EpubCFICtor as any)(cfi);
				const pos = Number(parsed?.spinePos);
				if (Number.isFinite(pos) && pos >= 0) return Math.min(1, Math.max(0, pos / spineCount));
			}
		} catch {}
		return 0;
	}

	/** Chapter label for a CFI, used by the expanded mark list. */
	function markChapter(cfi: string): string {
		try {
			if (!EpubCFICtor || !epubBook?.spine?.spineItems) return '';
			const parsed = new (EpubCFICtor as any)(cfi);
			const pos = Number(parsed?.spinePos);
			const href = epubBook.spine.spineItems[pos]?.href;
			if (href) return hrefToLabel.get(stripFragment(href)) ?? '';
		} catch {}
		return '';
	}

	let railMarks = $derived.by(() => {
		// Reading locationsReady here makes the list recompute once real
		// whole-book percentages become available.
		void locationsReady;
		void spineCount;
		void toc;
		return bookMarks
			.map((note) => ({
				note,
				kind: markKind(note),
				top: markFraction(note.cfi),
				chapter: markChapter(note.cfi)
			}))
			.sort((a, b) => a.top - b.top);
	});

	const SCALE_KEY = 'ferm:reader-scale';
	const CHROME_KEY = 'ferm:reader-chrome';
	let scale = $state(clampScale(readStoredScale()));

	let mount: HTMLDivElement | undefined = $state();
	let ready = $state(false);
	let loadingErr = $state('');
	let panel: 'toc' | 'notes' | 'search' | null = $state(null);
	// In-book full-text search runs over the loaded spine documents and keeps
	// CFIs so a result jumps to the exact passage. `searchTask` discards a
	// stale run when the query is submitted again or the reader closes.
	const SEARCH_LIMIT = 100;
	let searchQuery = $state('');
	let lastSearchQuery = $state('');
	let searchResults = $state<{ cfi: string; excerpt: string; chapter: string }[]>([]);
	let searchBusy = $state(false);
	let searchDone = $state(false);
	let searchTruncated = $state(false);
	let searchError = $state('');
	let searchInput = $state<HTMLInputElement | null>(null);
	let searchTask = 0;
	// The reading drawer is full-width and slides in only on phones (< sm).
	let narrow = $state(false);
	let toc = $state<{ href: string; label: string; depth: number }[]>([]);
	let chromeVisible = $state(readStoredChrome());
	let isFullscreen = $state(false);
	let rootEl = $state<HTMLDivElement | null>(null);
	// svelte-ignore state_referenced_locally
	let pct = $state(book.lastPct);

	// Selection: epub.js emits the CFI range plus the Contents of the viewed
	// section; the text is read from that window, with getRange as fallback
	// (iOS can report an empty window selection during the debounce).
	let selection = $state<{ cfi: string; text: string } | null>(null);
	let noteDraft = $state('');
	let composing = $state(false);
	let editing = $state<BookNote | null>(null);
	let editText = $state('');
	// Tapping a drawn mark opens its action sheet (the app's dialog-menu
	// standard): Add/Edit note or Delete the highlight.
	let markMenu = $state<BookNote | null>(null);
	// One-slot history stack behind the "back to previous position" button.
	let locationHistory = $state<string[]>([]);
	// Left mark rail: collapsed thin ticks; touch long-press expands it so
	// marks become precise tap targets.
	let railEl = $state<HTMLElement | null>(null);
	let railExpanded = $state(false);
	let railPressTimer: ReturnType<typeof setTimeout> | undefined;
	let railPressOrigin: { x: number; y: number } | null = null;
	let suppressRailClick = false;

	// epub.js objects exist only after the async client import; the shipped
	// types are not usable across that boundary, so the handles stay loose.
	let rendition: any = null;
	let epubBook: any = null;
	let EpubCFICtor: any = null;
	const seenContents = new WeakSet();
	let selTimer: ReturnType<typeof setTimeout> | undefined;
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let hrefToLabel = new Map<string, string>();
	let lastLoc: { cfi: string; pct: number; href: string } | null = null;
	let currentBookPosition = $state(0);

	// Tap-to-toggle state: a touch counts as a tap when it is short and
	// unmoved, so scrolling, swiping and long-press selection never hide the
	// chrome by accident. The last-touch timestamp swallows the synthetic
	// click that follows a tap.
	let touchAt = { t: 0, x: 0, y: 0 };
	let lastTouchTs = 0;
	let lastEndStamp = 0;

	function clampScale(v: number): number {
		return Math.min(180, Math.max(80, Math.round(v)));
	}
	function readStoredScale(): number {
		if (typeof localStorage === 'undefined') return 100;
		const n = Number(localStorage.getItem(SCALE_KEY));
		return Number.isFinite(n) && n > 0 ? n : 100;
	}
	function readStoredChrome(): boolean {
		if (typeof localStorage === 'undefined') return true;
		try {
			return localStorage.getItem(CHROME_KEY) !== 'hidden';
		} catch {
			return true;
		}
	}
	function setChromeVisible(value: boolean) {
		chromeVisible = value;
		try {
			localStorage.setItem(CHROME_KEY, value ? 'shown' : 'hidden');
		} catch {}
	}

	function flattenToc(items: Array<{ href?: string; label: string; subitems?: any[] }>, depth = 0): { href: string; label: string; depth: number }[] {
		const out: { href: string; label: string; depth: number }[] = [];
		for (const it of items) {
			const label = (it.label || '').replace(/\s+/g, ' ').trim();
			if (it.href && label) {
				out.push({ href: it.href, label, depth });
				hrefToLabel.set(stripFragment(it.href), label);
			}
			if (it.subitems?.length) out.push(...flattenToc(it.subitems, depth + 1));
		}
		return out;
	}
	function stripFragment(href: string): string {
		return href.split('#')[0];
	}

	function applyScale(next: number) {
		scale = clampScale(next);
		try {
			localStorage.setItem(SCALE_KEY, String(scale));
		} catch {}
		if (rendition) rendition.themes.fontSize(`${scale}%`);
	}

	// The Fullscreen button renders only where the API actually exists:
	// desktop Safari/Chrome and Android. iPhone Safari has NO element
	// Fullscreen — in a browser tab or in PWA standalone — so on iOS
	// there is no button, no toast, nothing useless: hiding the chrome
	// (eye or page tap) is the immersive mode there.
	const fsSupported =
		browser &&
		!!(document.fullscreenEnabled || 'webkitFullscreenElement' in document) &&
		!!((Element.prototype as any).requestFullscreen || (Element.prototype as any).webkitRequestFullscreen);

	function fullscreenOn(): any {
		return document.fullscreenElement ?? (document as any).webkitFullscreenElement ?? null;
	}

	async function toggleFullscreen() {
		if (!browser || !fsSupported) return;
		try {
			if (fullscreenOn()) {
				const exit = document.exitFullscreen ?? (document as any).webkitExitFullscreen;
				await exit?.call(document);
				return;
			}
			const el = rootEl as (HTMLElement & { webkitRequestFullscreen?: () => void }) | null;
			if (el?.requestFullscreen) {
				await el.requestFullscreen();
			} else if (el?.webkitRequestFullscreen) {
				el.webkitRequestFullscreen();
			}
		} catch {
			onError('The browser refused fullscreen.');
		}
	}

	async function goTo(target: string) {
		if (!rendition) return;
		panel = null;
		try {
			await rendition.display(target);
		} catch {
			onError('Could not open that section.');
		}
	}

	// Jumping to a mark saves the position we came from, so the floating
	// button at the right can bring the reader back after investigating.
	async function jumpToMark(n: BookNote) {
		if (!rendition) return;
		railExpanded = false;
		railPressTimer = undefined;
		panel = null;
		const here = lastLoc?.cfi || book.lastCfi;
		if (here && here !== n.cfi) {
			locationHistory = [...locationHistory.slice(-19), here];
		}
		try {
			await rendition.display(n.cfi);
		} catch {
			onError('Could not open that mark.');
		}
	}

	async function goBackToPrevious() {
		if (!rendition || locationHistory.length === 0) return;
		const target = locationHistory[locationHistory.length - 1]!;
		locationHistory = locationHistory.slice(0, -1);
		try {
			await rendition.display(target);
		} catch {
			onError('Could not return to the previous position.');
		}
	}

	function openRailPanel() {
		clearTimeout(railPressTimer);
		railPressTimer = undefined;
		railPressOrigin = null;
		suppressRailClick = true;
		railExpanded = true;
	}

	function startRailPress(e: PointerEvent) {
		suppressRailClick = false;
		if (railExpanded) return;
		const x = e.clientX;
		const y = e.clientY;
		railPressOrigin = { x, y };
		clearTimeout(railPressTimer);
		railPressTimer = setTimeout(openRailPanel, 400);
	}

	function moveRailPress(e: PointerEvent) {
		if (!railPressTimer || !railPressOrigin) return;
		if (Math.abs(e.clientX - railPressOrigin.x) > 8 || Math.abs(e.clientY - railPressOrigin.y) > 8) {
			clearTimeout(railPressTimer);
			railPressTimer = undefined;
			railPressOrigin = null;
		}
	}

	function endRailPress() {
		clearTimeout(railPressTimer);
		railPressTimer = undefined;
		railPressOrigin = null;
	}

	$effect(() => {
		if (!railExpanded || !browser) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') railExpanded = false;
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	$effect(() => {
		if (panel || editing || markMenu) railExpanded = false;
	});

	function openPanel(next: 'toc' | 'notes' | 'search') {
		panel = panel === next ? null : next;
		if (panel === 'search') {
			void tick().then(() => {
				searchInput?.focus();
				searchInput?.select();
			});
		}
	}

	/** Search one spine document's text, joining inline text nodes so a phrase
	 *  split by `<em>` or a link still matches. Returns exact CFIs. */
	function searchSectionDocument(
		section: any,
		doc: Document,
		query: string,
		limit: number
	): { cfi: string; excerpt: string }[] {
		const root = doc.body ?? doc.documentElement;
		if (!root) return [];
		const needle = query.toLowerCase();
		const blocks = new Set([
			'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
			'BLOCKQUOTE', 'PRE', 'TD', 'TH', 'DT', 'DD', 'FIGCAPTION',
			'DIV', 'SECTION', 'ARTICLE'
		]);
		const matches: { cfi: string; excerpt: string }[] = [];
		let nodes: Text[] = [];
		let text = '';
		let block: Element | null = null;

		const flush = (): boolean => {
			if (!text) return false;
			const haystack = text.toLowerCase();
			let pos = -1;
			while ((pos = haystack.indexOf(needle, pos + 1)) !== -1) {
				let startNode: Text | null = null;
				let startOffset = 0;
				let endNode: Text | null = null;
				let endOffset = 0;
				let acc = 0;
				const endPos = pos + needle.length;
				for (const n of nodes) {
					const len = n.data.length;
					if (!startNode && pos < acc + len) {
						startNode = n;
						startOffset = pos - acc;
					}
					if (endPos <= acc + len) {
						endNode = n;
						endOffset = endPos - acc;
						break;
					}
					acc += len;
				}
				if (startNode && endNode) {
					try {
						const range = doc.createRange();
						range.setStart(startNode, startOffset);
						range.setEnd(endNode, endOffset);
						const cfi = section.cfiFromRange(range) as string;
						const pad = 70;
						let excerpt = text
							.slice(Math.max(0, pos - pad), Math.min(text.length, endPos + pad))
							.replace(/\s+/g, ' ')
							.trim();
						if (pos > pad) excerpt = `…${excerpt}`;
						if (endPos + pad < text.length) excerpt = `${excerpt}…`;
						matches.push({ cfi, excerpt });
					} catch {}
				}
				if (matches.length >= limit) break;
			}
			return matches.length >= limit;
		};

		try {
			const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
			let node = walker.nextNode() as Text | null;
			while (node) {
				const parent = node.parentElement;
				const tag = parent?.tagName?.toUpperCase() ?? '';
				if (parent && !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(tag)) {
					let nextBlock: Element = root;
					let ancestor: Element | null = parent;
					while (ancestor) {
						if (blocks.has(ancestor.tagName?.toUpperCase() ?? '')) {
							nextBlock = ancestor;
							break;
						}
						ancestor = ancestor.parentElement;
					}
					if (block && nextBlock !== block) {
						if (flush()) break;
						nodes = [];
						text = '';
					}
					block = nextBlock;
					nodes.push(node);
					text += node.data;
				}
				node = walker.nextNode() as Text | null;
			}
			if (matches.length < limit) flush();
		} catch {}
		return matches;
	}

	async function runSearch() {
		const raw = searchQuery.trim();
		const task = ++searchTask;
		searchError = '';
		searchDone = false;
		searchTruncated = false;
		lastSearchQuery = raw;
		if (!raw) {
			searchResults = [];
			searchBusy = false;
			return;
		}
		if (!epubBook || !ready) {
			searchResults = [];
			searchBusy = false;
			searchError = 'Wait for the book to finish opening.';
			return;
		}
		searchBusy = true;
		const hits: { cfi: string; excerpt: string; chapter: string }[] = [];
		const load = epubBook.load.bind(epubBook);
		try {
			const spine: any[] = epubBook.spine?.spineItems ?? [];
			for (let i = 0; i < spine.length; i++) {
				if (task !== searchTask) return;
				const section = spine[i];
				if (!section?.href) continue;
				let doc: Document | undefined = section.document ?? section.contents?.ownerDocument;
				if (!doc) {
					try {
						await section.load(load);
						doc = section.document ?? section.contents?.ownerDocument;
					} catch {
						// One broken section should not abort the whole search.
					}
				}
				if (task !== searchTask) return;
				if (!doc) continue;
				const chapter = hrefToLabel.get(stripFragment(section.href)) ?? '';
				const found = searchSectionDocument(section, doc, raw, SEARCH_LIMIT - hits.length);
				for (const m of found) {
					hits.push({ cfi: m.cfi, excerpt: m.excerpt, chapter });
					if (hits.length >= SEARCH_LIMIT) break;
				}
				if (hits.length >= SEARCH_LIMIT) {
					searchTruncated = true;
					break;
				}
				// Yield so the results drawer and navigation keep painting on
				// phones while a long book is scanned.
				await new Promise((resolve) => setTimeout(resolve, 0));
			}
			if (task !== searchTask) return;
			searchResults = hits;
			searchDone = true;
		} catch {
			if (task === searchTask) searchError = 'Could not search this book.';
		} finally {
			if (task === searchTask) searchBusy = false;
		}
	}

	function flushSave() {
		clearTimeout(saveTimer);
		if (!lastLoc) return;
		const chapter = hrefToLabel.get(stripFragment(lastLoc.href)) ?? '';
		void fetch(`/api/books/${encodeURIComponent(book.id)}/position`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ cfi: lastLoc.cfi, pct: lastLoc.pct, chapter }),
			keepalive: true
		}).catch(() => {});
	}

	// Throttle the writes: relocated fires on every scroll step.
	function scheduleSave() {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			if (lastLoc) {
				pct = lastLoc.pct || pct;
				flushSave();
			}
		}, 1200);
	}

	function onRelocated(loc: { start?: { cfi?: string; href?: string; percentage?: number } }) {
		const s = loc?.start;
		if (!s?.cfi) return;
		markMenu = null; // navigating away closes any open mark sheet
		lastLoc = { cfi: s.cfi, pct: Number.isFinite(s.percentage) ? (s.percentage as number) : 0, href: s.href ?? '' };
		const wholeBookPct = markFraction(s.cfi);
		currentBookPosition = locationsReady
			? wholeBookPct
			: Math.min(1, Math.max(0, lastLoc.pct));
		pct = lastLoc.pct || pct;
		scheduleSave();
	}

	// The single gate into the selection toolbar. Deduped by CFI because
	// Blink fires BOTH the native `selected` event and our touchend/mouseup
	// capture for the same selection.
	let dismissedCfi = '';

	function applySelection(cfi: string, text: string) {
		if (!cfi || !text) return;
		// The same selection the user just Cancelled/used does not re-open
		// the toolbar from the poll; a NEW gesture clears this (touchstart).
		if (cfi === dismissedCfi) return;
		if (selection && selection.cfi === cfi && selection.text === text) return;
		selection = { cfi, text: text.slice(0, 500) };
		composing = false;
		noteDraft = '';
	}

	function onSelected(cfiRange: string, contents: any) {
		let text = '';
		try {
			text = String(contents?.window?.getSelection?.().toString() ?? '');
		} catch {}
		if (!text.trim()) {
			try {
				text = String(rendition?.getRange(cfiRange)?.toString() ?? '');
			} catch {}
		}
		// An empty emission (selection just cleared) keeps the open toolbar
		// alive until the user taps Cancel or acts on it.
		applySelection(cfiRange, text.trim());
	}

	// WebKit never fires `selectionchange` inside the content iframes, so
	// epub.js's `selected` event stays silent on iOS: we read the live
	// selection when the gesture ends and build the CFI range exactly the
	// way the library's own path does (new EpubCFI(range, contents.cfiBase)).
	function captureSelection(contents: any) {
		if (!contents?.window) return;
		let sel: Selection | null = null;
		try {
			sel = contents.window.getSelection?.() ?? null;
		} catch {
			return;
		}
		if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
		// A real selection but no CFI class is a broken import, not a
		// no-op: say so instead of staying silent.
		const CFI = EpubCFICtor ?? rendition?.epubcfi?.constructor;
		if (!CFI) {
			onError('The highlight engine did not load.');
			return;
		}
		const range = sel.getRangeAt(0);
		let text = '';
		let cfi = '';
		try {
			text = String(range.toString() ?? sel.toString() ?? '').trim();
			cfi = new CFI(range, contents.cfiBase).toString();
		} catch {
			return;
		}
		applySelection(cfi, text);
	}

	// A slow poll of the live selection is the only guaranteed capture:
	// iOS swallows touchend/mouseup while the text-interaction UI owns the
	// gesture. getContents() returns an ARRAY (one Contents per view) —
	// passing it as one was enough to kill the whole capture.
	// It no-ops unless some view holds a non-collapsed selection, and
	// applySelection dedupes by CFI.
	let selPoll: ReturnType<typeof setInterval> | undefined;

	function startSelectionPoll() {
		clearInterval(selPoll);
		selPoll = setInterval(() => {
			let list: any = null;
			try {
				list = rendition?.getContents?.();
			} catch {
				return;
			}
			if (!list) return;
			if (Array.isArray(list)) {
				for (const c of list) captureSelection(c);
			} else {
				captureSelection(list);
			}
		}, 700);
	}

	// Fast paths on top of the poll: where the events do arrive (Blink,
	// mouse engines) the toolbar appears within 220 ms instead of 700.
	function scheduleSelectionCapture(contents: any) {
		clearTimeout(selTimer);
		selTimer = setTimeout(() => {
			captureSelection(contents);
			selTimer = setTimeout(() => captureSelection(contents), 500);
		}, 220);
	}

	function clearSelection() {
		dismissedCfi = selection?.cfi ?? '';
		selection = null;
		composing = false;
		noteDraft = '';
		// Drop the native selection too, or iOS keeps the blue handles and
		// the poll would keep seeing the same range. getContents() is an
		// array of view Contents.
		try {
			const list = rendition?.getContents?.();
			const arr = Array.isArray(list) ? list : list ? [list] : [];
			for (const c of arr) {
				try {
					c?.window?.getSelection?.()?.removeAllRanges?.();
				} catch {}
			}
		} catch {}
	}

	function askAboutPassage(text: string) {
		const quote = text.replace(/\s+/g, ' ').trim();
		if (!quote) return;
		const chapter = hrefToLabel.get(stripFragment(lastLoc?.href ?? '')) ?? book.lastChapter ?? '';
		const source = `"${book.title}"${book.author ? ` by ${book.author}` : ''}${chapter ? `, ${chapter}` : ''}`;
		miniApps.askAgent(`From the book ${source}, explain this passage in context:\n\n> ${quote}`);
	}

	async function postBookMark(cfi: string, excerpt: string, note: string, kind: BookMarkKind): Promise<BookNote | null> {
		try {
			const res = await fetch(`/api/books/${encodeURIComponent(book.id)}/notes`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ cfi, excerpt, note, kind })
			});
			const d = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(d?.error ?? 'Could not save the mark.');
			const created = d.note as BookNote;
			notes = [created, ...notes.filter((x) => x.id !== created.id)];
			notesTotal += 1;
			bookMarks = [created, ...bookMarks.filter((x) => x.id !== created.id)];
			drawHighlight(created);
			return created;
		} catch (e) {
			onError((e as Error)?.message ?? 'Could not save the mark.');
			return null;
		}
	}

	function askSelection() {
		if (!selection) return;
		const sel = selection;
		clearSelection();
		// The passage becomes a violet question mark in the book as well as
		// opening the Ask conversation; the mark survives closing Ask.
		void postBookMark(sel.cfi, sel.text, '', 'question');
		askAboutPassage(sel.text);
	}

	function isChromeTapEvent(e: any): boolean {
		const el = e?.target as Element | null;
		// Never toggle on taps that hit marks, links or buttons in the text.
		if (el && typeof el.closest === 'function' && el.closest('a, button, [ref]')) return false;
		return true;
	}

	function toggleChrome() {
		if (selection || editing || markMenu) return;
		// An open drawer owns the screen: the first tap just closes it.
		if (panel) {
			panel = null;
			return;
		}
		setChromeVisible(!chromeVisible);
	}

	function onTouchStart(e: any) {
		// A fresh gesture can legally re-select the exact same range: let it
		// past the dismissed-CFI gate.
		dismissedCfi = '';
		const p = e?.changedTouches?.[0] ?? e?.touches?.[0];
		touchAt = { t: Date.now(), x: p?.clientX ?? 0, y: p?.clientY ?? 0 };
	}

	function onTouchEnd(e: any, contents?: any) {
		// The same native touchend can arrive twice: epub.js's forwarding
		// AND the direct document belt. One event = one handling.
		const stamp = e?.timeStamp ?? 0;
		if (stamp && stamp === lastEndStamp) return;
		lastEndStamp = stamp;
		// A mark tap already opened its sheet on touchstart: the rest of
		// this gesture must do nothing.
		if (markMenu) return;
		lastTouchTs = Date.now();
		if (railExpanded) {
			railExpanded = false;
			return;
		}
		// Always schedule the capture, BEFORE the tap tests: the long press
		// and handle drags — the gestures that actually select — exit the
		// toggle path below, and WebKit gives us no selectionchange to hook.
		if (contents) scheduleSelectionCapture(contents);
		const p = e?.changedTouches?.[0];
		if (!p) return;
		const dt = Date.now() - touchAt.t;
		const dx = p.clientX - touchAt.x;
		const dy = p.clientY - touchAt.y;
		// Ebook-reader paging: a fast, mostly-horizontal drag turns the
		// page. Swipe left = next, swipe right = previous. The freshness
		// gate makes a touchend without a recent touchstart inert.
		if (dt < 600 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) {
			dismissedCfi = '';
			void (dx < 0 ? rendition?.next() : rendition?.prev());
			return;
		}
		if (dt > 400) return;
		if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
		// A stationary tap on a mark opens its sheet instead of toggling.
		const pp = toParentPoint(e);
		if (pp && markTap(pp.x, pp.y)) return;
		if (!isChromeTapEvent(e)) return;
		toggleChrome();
	}

	function onClick(e: any) {
		// A tap already toggled via touchend; ignore its synthesized click.
		if (Date.now() - lastTouchTs < 600) return;
		if (railExpanded) {
			railExpanded = false;
			return;
		}
		const pp = toParentPoint(e);
		if (pp && markTap(pp.x, pp.y)) return;
		if (!isChromeTapEvent(e)) return;
		toggleChrome();
	}

	async function addHighlight(withNote: boolean) {
		if (!selection) return;
		if (withNote && !composing) {
			composing = true;
			return;
		}
		const note = withNote ? noteDraft.trim() : '';
		const sel = selection;
		await postBookMark(sel.cfi, sel.text, note, withNote ? 'note' : 'highlight');
		clearSelection();
	}

	// Draw an SVG mark for a mark. epub.js paints highlights inside an SVG
	// pane, so the styles argument is a map of SVG ATTRIBUTES (fill,
	// fill-opacity) — CSS properties like background-color are ignored and
	// the mark falls back to the engine default.
	function drawHighlight(n: BookNote) {
		if (!rendition || drawnIds.has(n.id)) return;
		try {
			rendition.annotations.highlight(
				n.cfi,
				{ id: n.id },
				// The tap opens the action sheet with the CURRENT mark data,
				// not the object captured when the mark was drawn. Where the
				// marks-pane proxy is alive this is the instant path; where
				// it is dead, the gesture handlers' markTap covers it.
				() => {
					markMenu = bookMarks.find((x) => x.id === n.id) ?? notes.find((x) => x.id === n.id) ?? n;
				},
				'ferm-note',
				{
					fill: markFill(markKind(n)),
					'fill-opacity': '0.35'
				}
			);
			drawnIds.add(n.id);
		} catch {
			// A stale CFI (edited book, different build) just won't mark.
		}
	}

	function redrawMark(n: BookNote) {
		try {
			rendition?.annotations.remove(n.cfi, 'highlight');
		} catch {}
		drawnIds.delete(n.id);
		drawHighlight(n);
	}

	function openEditor(id: string) {
		const n = notes.find((x) => x.id === id) ?? null;
		editing = n;
		editText = n?.note ?? '';
	}

	function markMenuEdit() {
		const n = markMenu;
		markMenu = null;
		if (n) openEditor(n.id);
	}

	function markMenuDelete() {
		const n = markMenu;
		markMenu = null;
		if (n) void removeNote(n);
	}

	function handleMarkMenuKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			markMenu = null;
			return;
		}
		runActionMenuShortcut(event, [
			{ key: ACTION_MENU_KEYS.bookHighlight.edit, run: markMenuEdit }
		]);
	}

	// marks-pane's proxy binds to the contentDocument that exists when the
	// pane is BORN — the srcdoc frame can swap documents after that and
	// then the engine never re-delivers taps to the mark listeners. So we
	// hit-test the live annotation rects ourselves: the iframe event's
	// local point is mapped to parent coordinates and matched against each
	// highlight mark's client rects (already parent-space).
	function toParentPoint(ev: any): { x: number; y: number } | null {
		const t = ev?.changedTouches?.[0] ?? ev;
		if (!t || typeof t.clientX !== 'number') return null;
		try {
			const fe = ev?.view?.frameElement as Element | null;
			const r = fe?.getBoundingClientRect?.();
			return { x: t.clientX + (r?.left ?? 0), y: t.clientY + (r?.top ?? 0) };
		} catch {
			return { x: t.clientX, y: t.clientY };
		}
	}

	function markUnderPoint(cx: number, cy: number): BookNote | null {
		if (!rendition) return null;
		let anns: any[] = [];
		try {
			anns = Object.values(rendition.annotations?._annotations ?? {}) as any[];
		} catch {
			return null;
		}
		for (const a of anns) {
			if (!a || a.type !== 'highlight') continue;
			const el = a.mark?.element;
			if (!el || typeof el.getClientRects !== 'function') continue;
			let hit = false;
			try {
				for (const r of Array.from(el.getClientRects()) as DOMRect[]) {
					if (r.left <= cx && r.right >= cx && r.top <= cy && r.bottom >= cy) {
						hit = true;
						break;
					}
				}
			} catch {}
			if (!hit) continue;
			const n = bookMarks.find((x) => x.id === a.data?.id) ?? notes.find((x) => x.id === a.data?.id);
			if (n) return n;
		}
		return null;
	}

	function markTap(x: number, y: number): boolean {
		const n = markUnderPoint(x, y);
		if (!n) return false;
		markMenu = n;
		return true;
	}

	async function saveEdit() {
		if (!editing) return;
		const beforeKind = markKind(editing);
		try {
			const res = await fetch(`/api/books/${encodeURIComponent(book.id)}/notes/${encodeURIComponent(editing.id)}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ note: editText.trim() })
			});
			if (!res.ok) throw new Error('Could not save the note.');
			const updated = (await res.json()).note as BookNote;
			notes = notes.map((x) => (x.id === updated.id ? updated : x));
			bookMarks = bookMarks.map((x) => (x.id === updated.id ? updated : x));
			if (markKind(updated) !== beforeKind) redrawMark(updated);
		} catch (e) {
			onError((e as Error)?.message ?? 'Could not save the note.');
			return;
		}
		editing = null;
	}

	async function removeNote(n: BookNote) {
		try {
			const res = await fetch(`/api/books/${encodeURIComponent(book.id)}/notes/${encodeURIComponent(n.id)}`, {
				method: 'DELETE'
			});
			if (!res.ok) throw new Error('Could not remove the note.');
			deletedMarkIds.add(n.id);
			notes = notes.filter((x) => x.id !== n.id);
			bookMarks = bookMarks.filter((x) => x.id !== n.id);
			notesTotal = Math.max(0, notesTotal - 1);
			drawnIds.delete(n.id);
			try {
				rendition?.annotations.remove(n.cfi, 'highlight');
			} catch {}
		} catch (e) {
			onError((e as Error)?.message ?? 'Could not remove the note.');
		}
		if (editing?.id === n.id) editing = null;
	}

	// Pull every mark for the book in 100-item pages so the rail plots the
	// whole book, not only the drawer's first loaded page.
	async function loadAllMarks() {
		const byId = new Map<string, BookNote>();
		for (const n of notes) byId.set(n.id, n);
		for (const n of bookMarks) byId.set(n.id, n);
		try {
			let before: number | undefined;
			let beforeId: string | undefined;
			for (let page = 0; page < 200; page++) {
				const params = new URLSearchParams({ limit: '100' });
				if (before !== undefined && beforeId) {
					params.set('before', String(before));
					params.set('before_id', beforeId);
				}
				const res = await fetch(`/api/books/${encodeURIComponent(book.id)}/notes?${params}`);
				if (!res.ok) break;
				const d = await res.json();
				const list = Array.isArray(d.notes) ? (d.notes as BookNote[]) : [];
				for (const n of list) {
					// Keep the local copy when present: it may carry a just-saved edit.
					if (!byId.has(n.id)) byId.set(n.id, n);
				}
				if (!d.hasMore || !d.nextCursor) break;
				before = d.nextCursor.created_at;
				beforeId = d.nextCursor.id;
			}
		} catch {}
		// Overlay the current local copies so edits or marks created while the
		// pages were in flight are not lost, then drop locally deleted ones.
		for (const n of notes) byId.set(n.id, n);
		for (const n of bookMarks) byId.set(n.id, n);
		for (const id of deletedMarkIds) byId.delete(id);
		bookMarks = [...byId.values()];
		for (const n of bookMarks) drawHighlight(n);
	}

	// The drawer pages like every other list: 50 at a time, a sentinel plus
	// IntersectionObserver loads the next page when it scrolls into reach.
	async function loadMoreNotes() {
		if (loadingNotes || !notesHasMore || !notesCursor || !browser) return;
		loadingNotes = true;
		try {
			const q = `?limit=50&before=${notesCursor.created_at}&before_id=${encodeURIComponent(notesCursor.id)}`;
			const d = await (await fetch(`/api/books/${encodeURIComponent(book.id)}/notes${q}`)).json();
			const more = (Array.isArray(d.notes) ? d.notes : []) as BookNote[];
			const fresh = more.filter((n) => !notes.some((x) => x.id === n.id));
			notes = [...notes, ...fresh];
			const known = new Set(bookMarks.map((x) => x.id));
			const freshMarks = fresh.filter((n) => !known.has(n.id));
			if (freshMarks.length) bookMarks = [...bookMarks, ...freshMarks];
			for (const n of fresh) drawHighlight(n);
			notesHasMore = !!d.hasMore;
			notesCursor = d.nextCursor ?? null;
			if (typeof d.total === 'number') notesTotal = d.total;
		} catch {
			onError('Failed to load more notes.');
			notesHasMore = false;
		} finally {
			loadingNotes = false;
		}
	}

	// Re-created after each page (loadingNotes flips): a still-visible
	// sentinel fires the new observer at once, so short pages chain-load.
	// The root is the drawer's own scroll box — the list scrolls inside the
	// aside, so viewport-relative intersection would never fire.
	$effect(() => {
		const el = notesSentinel;
		if (panel !== 'notes' || !el || !notesHasMore || loadingNotes) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) void loadMoreNotes();
			},
			{ root: notesScroll, rootMargin: '200px 0px' }
		);
		observer.observe(el);
		return () => observer.disconnect();
	});

	// The mount callback must stay synchronous: Svelte only runs the returned
	// cleanup if it did not come from a promise.
	onMount(() => {
		if (browser && mount) {
			void open();
			const mq = matchMedia('(max-width: 639px)');
			narrow = mq.matches;
			const onMq = (e: MediaQueryListEvent) => (narrow = e.matches);
			mq.addEventListener('change', onMq);
			const onFlush = () => flushSave();
			const onVisible = () => {
				if (document.visibilityState === 'hidden') flushSave();
			};
			window.addEventListener('pagehide', onFlush);
			document.addEventListener('visibilitychange', onVisible);
			const onFs = () => (isFullscreen = !!fullscreenOn());
			document.addEventListener('fullscreenchange', onFs);
			document.addEventListener('webkitfullscreenchange', onFs);
			return () => {
				mq.removeEventListener('change', onMq);
				window.removeEventListener('pagehide', onFlush);
				document.removeEventListener('visibilitychange', onVisible);
				document.removeEventListener('fullscreenchange', onFs);
				document.removeEventListener('webkitfullscreenchange', onFs);
				clearTimeout(saveTimer);
				clearTimeout(selTimer);
				clearInterval(selPoll);
				clearTimeout(railPressTimer);
				alive = false;
				searchTask += 1;
				try {
					rendition?.destroy();
					epubBook?.destroy();
				} catch {}
				rendition = null;
				epubBook = null;
			};
		}
	});

	async function open() {
		try {
			const { default: ePub, EpubCFI } = await import('epubjs');
			EpubCFICtor = EpubCFI;
			// Fetch the bytes and hand epub.js an ArrayBuffer. A plain URL
			// only works when it ends in `.epub`: determineType() treats an
			// extension-less string as an UNPACKED directory and starts
			// fetching META-INF/container.xml, which 404s and hangs forever.
			const fileRes = await fetch(`/api/books/${encodeURIComponent(book.id)}/file`);
			if (!fileRes.ok) throw new Error('The stored EPUB could not be fetched.');
			epubBook = ePub(await fileRes.arrayBuffer());
			spineCount = epubBook.spine?.spineItems?.length ?? 0;
			rendition = epubBook.renderTo(mount!, { flow: 'scrolled', spread: 'none', width: '100%', height: '100%' });
			rendition.themes.fontSize(`${scale}%`);
			rendition.on('selected', onSelected);
			rendition.on('relocated', onRelocated);
			rendition.on('touchstart', onTouchStart);
			rendition.on('touchend', onTouchEnd);
			rendition.on('click', onClick);
			// mouseup covers engines that forward no `selected` either; the
			// applySelection CFI dedupe makes the double path harmless.
			rendition.on('mouseup', (_e: any, contents: any) => scheduleSelectionCapture(contents));
			// A desktop gesture always starts with mousedown: it clears the
			// dismissed-range gate so the same words can be re-highlighted.
			rendition.on('mousedown', () => (dismissedCfi = ''));
			// Belt over the forwarded chain: attach the gesture capture to
			// each section's OWN contents the moment it renders, so a miss
			// in rendition's event passing can never silence iOS again.
			rendition.hooks.content.register((contents: any) => {
				if (seenContents.has(contents)) return;
				seenContents.add(contents);
				contents.on('touchend', () => scheduleSelectionCapture(contents));
				contents.on('mouseup', () => scheduleSelectionCapture(contents));
				// Native-dispatch belt: listeners registered from the parent
				// ALWAYS receive real input events over a sandboxed content
				// document — only in-frame script-generated events are
				// isolated there. The timeStamp gate in onTouchEnd makes a
				// double delivery (forwarded + direct) handle exactly once.
				try {
					const doc = contents.document;
					if (doc) {
						doc.addEventListener('touchstart', onTouchStart, { passive: true });
						doc.addEventListener('touchend', (ev: Event) => onTouchEnd(ev, contents), { passive: true });
						doc.addEventListener('mouseup', () => scheduleSelectionCapture(contents), { passive: true });
					}
				} catch {}
			});

			// A failed restore position must not leave a silent blank page:
			// retry at the book's start, and surface the error if that fails.
			try {
				await rendition.display(book.lastCfi || undefined);
			} catch {
				try {
					await rendition.display();
				} catch {
					loadingErr = 'This EPUB could not be rendered.';
				}
			}
			// Measure again after the first paint: Vite dev fonts/CSS can
			// settle after mount, and a 0-px iframe stays blank forever.
			requestAnimationFrame(() => {
				try {
					rendition?.resize();
				} catch {}
			});

			const nav = await epubBook.loaded.navigation;
			toc = flattenToc(nav.toc ?? []);
			// Whole-book percentages: generate in the background; relocated
			// keeps reporting 0% until it finishes. The rail updates when it
			// resolves, and meanwhile uses the spine section as a fallback.
			void epubBook.locations
				.generate(640)
				.then(() => {
					if (!alive) return;
					locationsReady = true;
					if (lastLoc?.cfi) {
						const current = markFraction(lastLoc.cfi);
						if (Number.isFinite(current)) currentBookPosition = current;
					}
				})
				.catch(() => {});
			await tick();
			for (const n of notes) drawHighlight(n);
			ready = true;
			void loadAllMarks();
			startSelectionPoll();
		} catch (e) {
			loadingErr = (e as Error)?.message ?? 'Could not open this EPUB.';
		}
	}
</script>

<div class="relative h-dvh overflow-hidden bg-white dark:bg-stone-950" bind:this={rootEl}>
	<!-- The book owns the viewport. A definite height chain (h-dvh → h-full)
		is required: epub.js measures the container at mount, and a percentage
		height under only `min-h-dvh` resolves to 0 and renders nothing. -->
	<!-- The book owns the viewport edge-to-edge on phones: side padding
		here showed the dark app background as black "margins" next to the
		white page. Desktop keeps the framing columns. Only the status-bar
		safe area is inset; the chrome floats over the page instead of
		reserving a full command line. -->
	<div class="mx-auto h-full w-full max-w-3xl px-0 pt-[env(safe-area-inset-top)] sm:px-6">
		<div bind:this={mount} class="h-full w-full"></div>
	</div>

	{#if loadingErr}
		<div class="absolute inset-0 z-10 grid place-items-center bg-white/95 px-6 dark:bg-stone-950/95">
			<p class="max-w-md rounded-2xl border border-dashed border-rose-300 px-4 py-6 text-center text-sm text-rose-600">{loadingErr}</p>
		</div>
	{:else if !ready}
		<!-- Never a black void while opening: the unzip is real work. -->
		<div class="pointer-events-none absolute inset-0 grid place-items-center">
			<p class="rounded-full border border-stone-200/80 bg-white/85 px-4 py-1.5 text-xs text-stone-500 shadow-sm backdrop-blur dark:border-stone-800/80 dark:bg-stone-900/85 dark:text-stone-400">Opening book…</p>
		</div>
	{/if}

	{#if chromeVisible}
		<!-- Floating chrome: back left, commands right. No bar, no footer. -->
		<div class="absolute top-[calc(env(safe-area-inset-top)_+_1.5rem)] right-2 left-2 z-20 flex items-start justify-between">
			<button
				type="button"
				class="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-stone-200/80 bg-white/85 text-stone-600 shadow-sm backdrop-blur hover:bg-stone-100 dark:border-stone-800/80 dark:bg-stone-900/85 dark:text-stone-300"
				aria-label="Back to Library"
				onclick={() => {
					if (window.history.length > 1) window.history.back();
					else void goto('/admin/library');
				}}
			><ArrowLeft class="h-4 w-4" /></button>
			<div class="flex items-center gap-1 rounded-full border border-stone-200/80 bg-white/85 p-1 shadow-sm backdrop-blur dark:border-stone-800/80 dark:bg-stone-900/85">
				<button type="button" class="grid h-8 w-8 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Smaller text" onclick={() => applyScale(scale - 10)}><Minus class="h-4 w-4" /></button>
				<button type="button" class="grid h-8 w-8 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Larger text" onclick={() => applyScale(scale + 10)}><Plus class="h-4 w-4" /></button>
				<span class="h-4 w-px bg-stone-200 dark:bg-stone-700" aria-hidden="true"></span>
				<button type="button" class="grid h-8 w-8 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-pressed={panel === 'toc'} aria-label="Table of contents" onclick={() => (panel = panel === 'toc' ? null : 'toc')}><List class="h-4 w-4" /></button>
				<button type="button" class="grid h-8 w-8 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-pressed={panel === 'search'} aria-label="Search in book" onclick={() => openPanel('search')}><Search class="h-4 w-4" /></button>
				<button type="button" class="relative grid h-8 w-8 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-pressed={panel === 'notes'} aria-label="Highlights and notes" onclick={() => (panel = panel === 'notes' ? null : 'notes')}>
					<Bookmark class="h-4 w-4" />
					{#if notesTotal > 0}<span class="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-semibold text-stone-900">{notesTotal}</span>{/if}
				</button>
				<button type="button" class="relative grid h-8 w-8 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label={miniApps.agentChatActive ? 'Open Ask (answer in progress)' : miniApps.agentChatUnread ? 'Open Ask (new answer)' : 'Open Ask'} title="Ask" onclick={() => miniApps.openAgent()}>
					<MessageCircle class="h-4 w-4" />
					{#if miniApps.agentChatActive || miniApps.agentChatUnread}
						<span class="absolute top-0.5 right-0.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-stone-900 {miniApps.agentChatActive ? 'bg-emerald-500' : 'bg-amber-400'}" aria-hidden="true"></span>
					{/if}
				</button>
				{#if fsSupported}
					<button type="button" class="grid h-8 w-8 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-pressed={isFullscreen} aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen (hides the browser bars)'} onclick={() => void toggleFullscreen()}>{#if isFullscreen}<Minimize2 class="h-4 w-4" />{:else}<Maximize2 class="h-4 w-4" />{/if}</button>
				{/if}
				<button type="button" class="grid h-8 w-8 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Hide controls" title="Hide controls (tap the page to show them again)" onclick={() => setChromeVisible(false)}><EyeOff class="h-4 w-4" /></button>
			</div>
		</div>
	{:else}
		<!-- Hidden chrome leaves one small eye at the corner: the page tap
			toggles too, but the affordance must never be invisible. Ask stays
			visible beside it while an answer is running or arrived unseen, so
			closing the dialog never hides the conversation. The book paper is
			always light, so these pills stay light with dark icons in dark mode. -->
		<div class="absolute top-[calc(env(safe-area-inset-top)_+_1.5rem)] right-2 z-20 flex items-center gap-1">
			{#if miniApps.agentChatActive || miniApps.agentChatUnread}
				<button
					type="button"
					class="relative grid h-9 w-9 place-items-center rounded-full border border-stone-300/80 bg-white/95 text-stone-700 shadow-md backdrop-blur hover:bg-white hover:text-stone-900"
					aria-label={miniApps.agentChatActive ? 'Open Ask (answer in progress)' : 'Open Ask (new answer)'}
					title="Open Ask"
					onclick={() => miniApps.openAgent()}
				>
					<MessageCircle class="h-4 w-4" />
					<span class="absolute top-1 right-1 h-2 w-2 rounded-full ring-2 ring-white {miniApps.agentChatActive ? 'bg-emerald-500' : 'bg-amber-400'}" aria-hidden="true"></span>
				</button>
			{/if}
			<button
				type="button"
				class="grid h-9 w-9 place-items-center rounded-full border border-stone-300/80 bg-white/95 text-stone-700 shadow-md backdrop-blur hover:bg-white hover:text-stone-900"
				aria-label="Show controls"
				onclick={() => setChromeVisible(true)}
			><Eye class="h-4 w-4" /></button>
		</div>
	{/if}

	{#if panel}
		<!-- The drawer sits under the floating chrome: top padding clears
			the command cluster so both stay tappable. -->
		<aside
			class="fixed inset-y-0 right-0 z-30 flex w-full flex-col border-l border-stone-200 bg-white/98 pt-[calc(env(safe-area-inset-top)_+_0.75rem)] backdrop-blur sm:w-[min(21rem,100vw)] dark:border-stone-800 dark:bg-stone-950/98"
			transition:fly={{ x: narrow ? '100%' : 0, opacity: 1, duration: narrow ? motionMs(PANEL_MS) : 0 }}
			aria-label={panel === 'toc' ? 'Table of contents' : panel === 'notes' ? 'Highlights and notes' : 'Search in book'}
		>
			<div class="flex items-center justify-between px-4 py-2">
				<h2 class="min-w-0 truncate text-xs font-medium uppercase tracking-widest text-stone-500">{panel === 'toc' ? book.title : panel === 'notes' ? `Notes (${notesTotal})` : 'Search'}</h2>
				<button type="button" class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Close panel" onclick={() => (panel = null)}><X class="h-4 w-4" /></button>
			</div>
			{#if panel === 'search'}
				<form class="px-4 pb-2" onsubmit={(e) => { e.preventDefault(); void runSearch(); }}>
					<div class="flex items-center gap-1.5">
						<input
							bind:this={searchInput}
							bind:value={searchQuery}
							type="search"
							enterkeyhint="search"
							placeholder="Search in this book"
							aria-label="Search in this book"
							class="min-h-9 min-w-0 flex-1 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-base text-stone-800 outline-none placeholder:text-stone-400 focus:border-stone-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
						/>
						<button
							type="submit"
							class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-stone-700 dark:hover:bg-stone-600"
							aria-label="Find matches"
							disabled={searchBusy || !searchQuery.trim()}
						><Search class="h-4 w-4" /></button>
					</div>
				</form>
			{/if}
			<div class="min-h-0 flex-1 overflow-y-auto px-2 pb-6" bind:this={notesScroll}>
				{#if panel === 'toc'}
					{#if toc.length === 0}
						<p class="px-2 py-6 text-center text-sm text-stone-500">This book has no table of contents.</p>
					{:else}
						<ul class="space-y-0.5">
							{#each toc as t (t.href)}
								<li>
									<button
										type="button"
										class="block w-full rounded-lg px-2 py-1.5 text-left text-[13px] text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
										style="padding-left: {8 + t.depth * 12}px"
										onclick={() => void goTo(t.href)}
									>{t.label}</button>
								</li>
							{/each}
						</ul>
					{/if}
				{:else if panel === 'search'}
					{#if searchBusy}
						<p class="px-2 py-6 text-center text-xs text-stone-500 dark:text-stone-400">Searching…</p>
					{:else if searchError}
						<p class="px-2 py-6 text-center text-xs text-rose-600 dark:text-rose-400">{searchError}</p>
					{:else if searchDone && searchResults.length === 0}
						<p class="px-2 py-6 text-center text-xs text-stone-500 dark:text-stone-400">No matches for “{lastSearchQuery}”.</p>
					{:else if searchResults.length > 0}
						<p class="px-2 pb-1.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
							{searchResults.length}{searchTruncated ? '+' : ''} {searchResults.length === 1 ? 'match' : 'matches'} for “{lastSearchQuery}”
						</p>
						<ul class="space-y-1.5">
							{#each searchResults as r (r.cfi)}
								<li>
									<button
										type="button"
										class="block w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-left hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:hover:bg-stone-800"
										onclick={() => void goTo(r.cfi)}
									>
										<span class="line-clamp-3 text-[12px] leading-snug text-stone-700 dark:text-stone-300">{r.excerpt}</span>
										{#if r.chapter}<span class="mt-1 block truncate text-[10px] font-medium uppercase tracking-wide text-stone-400 dark:text-stone-500">{r.chapter}</span>{/if}
									</button>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="px-2 py-6 text-center text-xs text-stone-500 dark:text-stone-400">Type a word or phrase to search this book.</p>
					{/if}
				{:else}
					{#if notes.length === 0}
						<p class="px-2 py-6 text-center text-sm text-stone-500">No highlights, notes, or questions yet. Select text in the book to add one.</p>
					{:else}
						<ul class="space-y-2 px-2">
							{#each notes as n (n.id)}
								<li class="rounded-xl border border-stone-200 bg-white px-3 py-2 dark:border-stone-800 dark:bg-stone-900">
									<button type="button" class="block text-left" onclick={() => void jumpToMark(n)}>
										<p class="line-clamp-2 text-[12px] italic text-stone-600 dark:text-stone-400">{n.excerpt || 'Highlighted text'}</p>
									</button>
									{#if n.note}<p class="mt-1 whitespace-pre-wrap text-[12px] text-stone-800 dark:text-stone-200">{n.note}</p>{/if}
									<div class="mt-1 flex items-center justify-end gap-1">
										<button type="button" class="rounded px-2 py-0.5 text-[11px] font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800" onclick={() => openEditor(n.id)}>Edit</button>
										<button type="button" class="grid h-6 w-6 place-items-center rounded text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove note" onclick={() => void removeNote(n)}><Trash2 class="h-3.5 w-3.5" /></button>
									</div>
								</li>
							{/each}
						</ul>
						{#if notesHasMore}
							<div bind:this={notesSentinel} class="py-2 text-center text-[11px] tabular-nums text-stone-400 dark:text-stone-500">
								{loadingNotes ? 'Loading…' : `${notes.length} of ${notesTotal} shown`}
							</div>
						{/if}
					{/if}
				{/if}
			</div>
		</aside>
	{/if}

	<!-- Chapter navigation: bottom corners, thumb-reachable. Hidden with the
		chrome, and while the selection toolbar or a drawer owns the screen. -->
	{#if ready && chromeVisible && !selection && !editing && !panel}
		<div class="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-center justify-between px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
			<button
				type="button"
				class="pointer-events-auto grid h-10 w-10 place-items-center rounded-full border border-stone-200/70 bg-white/70 text-stone-500 shadow-sm backdrop-blur transition hover:bg-white active:scale-95 motion-reduce:transition-none dark:border-stone-800/70 dark:bg-stone-900/70 dark:text-stone-400 dark:hover:bg-stone-900"
				aria-label="Previous chapter"
				onclick={() => void rendition?.prev()}
			><ChevronLeft class="h-5 w-5" /></button>
			<button
				type="button"
				class="pointer-events-auto grid h-10 w-10 place-items-center rounded-full border border-stone-200/70 bg-white/70 text-stone-500 shadow-sm backdrop-blur transition hover:bg-white active:scale-95 motion-reduce:transition-none dark:border-stone-800/70 dark:bg-stone-900/70 dark:text-stone-400 dark:hover:bg-stone-900"
				aria-label="Next chapter"
				onclick={() => void rendition?.next()}
			><ChevronRight class="h-5 w-5" /></button>
		</div>
	{/if}
</div>

<!-- Mark rail: the thin track is always easy to reach. Long-press opens a
	full-height drawer, with large mark targets and the current reading position. -->
{#if ready && railMarks.length > 0 && !(narrow && panel) && !editing}
	{#if railExpanded}
		<aside
			bind:this={railEl}
			class="fixed inset-y-0 left-0 z-40 flex w-full flex-col border-r border-stone-200 bg-white/98 pt-[env(safe-area-inset-top)] shadow-xl backdrop-blur sm:w-[min(21rem,100vw)] dark:border-stone-800 dark:bg-stone-950/98"
			aria-label="Marks in book"
			transition:fly={{ x: narrow ? '-100%' : '-1.5rem', opacity: 0.15, duration: motionMs(PANEL_MS) }}
		>
			<div class="flex min-h-12 items-center justify-between border-b border-stone-200 px-4 py-2 dark:border-stone-800">
				<h2 class="min-w-0 truncate text-xs font-medium uppercase tracking-widest text-stone-500 dark:text-stone-400">
					Marks in book · {railMarks.length}
				</h2>
				<button
					type="button"
					class="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
					aria-label="Close marks"
					onclick={() => (railExpanded = false)}
				><X class="h-5 w-5" /></button>
			</div>
			<div class="border-b border-stone-200 px-4 py-3 dark:border-stone-800">
				<div class="mb-1 flex items-center justify-between gap-2 text-xs">
					<span class="font-medium text-sky-700 dark:text-sky-300">You are here</span>
					<span class="tabular-nums text-stone-500 dark:text-stone-400">{Math.round(currentBookPosition * 100)}%</span>
				</div>
				<div class="h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800" role="meter" aria-label="Reading position" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(currentBookPosition * 100)}>
					<div class="h-full rounded-full bg-sky-500 transition-[width] duration-200 motion-reduce:transition-none" style="width: {currentBookPosition * 100}%"></div>
				</div>
			</div>
			<div class="min-h-0 flex-1 overflow-y-auto px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
				<ul class="space-y-2 py-3">
					{#each railMarks as m (m.note.id)}
						<li>
							<button
								type="button"
								class="flex min-h-14 w-full items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2 text-left hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:hover:bg-stone-800"
								aria-label="{markLabel(m.kind)} at {Math.round(m.top * 100)}%: {m.note.excerpt || markLabel(m.kind)}"
								onclick={() => void jumpToMark(m.note)}
							>
								<span class="h-3 w-3 shrink-0 rounded-full {markDotClass(m.kind)}"></span>
								<span class="min-w-0 flex-1">
									<span class="flex items-center gap-2">
										<span class="text-xs font-semibold text-stone-800 dark:text-stone-100">{markLabel(m.kind)}</span>
										<span class="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-stone-500 dark:bg-stone-800 dark:text-stone-400">{Math.round(m.top * 100)}%</span>
									</span>
									{#if m.chapter}<span class="mt-0.5 block truncate text-[10px] uppercase tracking-wide text-stone-400 dark:text-stone-500">{m.chapter}</span>{/if}
									<span class="mt-0.5 block truncate text-xs text-stone-600 dark:text-stone-300">{m.note.excerpt || markLabel(m.kind)}</span>
								</span>
							</button>
						</li>
					{/each}
				</ul>
			</div>
		</aside>
	{:else}
		<nav
			bind:this={railEl}
			aria-label="Marks in book"
			class="fixed left-0 top-[calc(env(safe-area-inset-top)_+_5rem)] bottom-[calc(env(safe-area-inset-bottom)_+_4rem)] z-10 w-4 select-none"
			style="-webkit-touch-callout: none;"
			onpointerdown={startRailPress}
			onpointermove={moveRailPress}
			onpointerup={endRailPress}
			onpointercancel={endRailPress}
			onpointerleave={endRailPress}
			oncontextmenu={(e) => e.preventDefault()}
		>
			<div class="pointer-events-none absolute inset-y-0 left-0 w-0.5 rounded-full bg-stone-300/70 dark:bg-stone-600/70"></div>
			{#each railMarks as m (m.note.id)}
				<button
					type="button"
					class="absolute left-0 flex h-4 w-3.5 -translate-y-1/2 items-center rounded-r-full pl-0.5"
					style="top: {Math.min(99.5, Math.max(0.5, m.top * 100))}%"
					aria-label="{markLabel(m.kind)} at {Math.round(m.top * 100)}%: {m.note.excerpt || markLabel(m.kind)}"
					title="{markLabel(m.kind)} · {Math.round(m.top * 100)}%"
					onclick={() => {
						if (suppressRailClick) return;
						openRailPanel();
					}}
				><span class="block h-1 w-2.5 rounded-full {markDotClass(m.kind)}"></span></button>
			{/each}
		</nav>
	{/if}
{/if}

<!-- Return button after jumping to a mark: restores the saved position. -->
{#if ready && locationHistory.length > 0 && !panel}
	<button
		type="button"
		class="fixed right-3 top-1/2 z-30 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-stone-200/80 bg-white/90 text-stone-600 shadow-md backdrop-blur transition hover:bg-white active:scale-95 motion-reduce:transition-none dark:border-stone-800/80 dark:bg-stone-900/90 dark:text-stone-300 dark:hover:bg-stone-900"
		aria-label="Back to previous position"
		title="Back to previous position"
		onclick={() => void goBackToPrevious()}
	><Undo2 class="h-4 w-4" /></button>
{/if}

<!-- Selection toolbar: appears after text is chosen, chrome hidden or not. -->
{#if selection}
	<div class="fixed inset-x-0 bottom-6 z-30 flex justify-center px-4">
		<div class="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-2 shadow-xl dark:border-stone-800 dark:bg-stone-900">
			<p class="line-clamp-2 px-1 pb-1.5 text-[12px] italic text-stone-500">{selection.text}</p>
			{#if composing}
				<textarea
					class="mb-1.5 min-h-16 w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-base text-stone-800 outline-none focus:border-stone-400 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
					placeholder="Your note…"
					bind:value={noteDraft}
				></textarea>
			{/if}
			<div class="flex items-center justify-end gap-1">
				<button type="button" class="rounded-full px-2.5 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" onclick={clearSelection}>Cancel</button>
				{#if composing}
					<button type="button" class="rounded-full bg-stone-900 px-3 py-1 text-xs font-medium text-white hover:bg-stone-800 dark:bg-stone-700" onclick={() => void addHighlight(true)}>Save note</button>
				{:else}
					<button type="button" class="rounded-full px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" onclick={() => void addHighlight(true)}>+ Note</button>
					<button type="button" class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" onclick={askSelection}><MessageCircle class="h-3.5 w-3.5" /> Ask</button>
					<button type="button" class="rounded-full bg-amber-400 px-3 py-1 text-xs font-medium text-stone-900 hover:bg-amber-300" onclick={() => void addHighlight(false)}>Highlight</button>
				{/if}
			</div>
		</div>
	</div>
{/if}

<!-- Note editor overlay for saved highlights. -->
{#if editing}
	<div
		class="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/40 backdrop-blur-md dark:bg-black/60 sm:items-center"
		role="dialog"
		aria-modal="true"
		aria-label="Edit note"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) editing = null; }}
		onkeydown={(e) => { if (e.key === 'Escape') editing = null; }}
	>
		<div class="w-full max-w-md rounded-t-2xl bg-white p-4 shadow-xl dark:bg-stone-900 sm:rounded-2xl">
			<div class="mb-2 flex items-center justify-between">
				<h3 class="text-xs font-medium uppercase tracking-widest text-stone-500">Note</h3>
				<button type="button" class="grid h-7 w-7 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Close" onclick={() => (editing = null)}><X class="h-4 w-4" /></button>
			</div>
			<p class="mb-2 line-clamp-3 text-[12px] italic text-stone-500">{editing.excerpt}</p>
			<textarea
				class="min-h-24 w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-base text-stone-800 outline-none focus:border-stone-400 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
				placeholder="Your note…"
				bind:value={editText}
			></textarea>
			<div class="mt-3 flex items-center justify-between">
				<button type="button" class="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40" onclick={() => { const n = editing; if (n) void removeNote(n); }}><Trash2 class="h-3.5 w-3.5" /> Remove</button>
				<button type="button" class="rounded-full bg-stone-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 dark:bg-stone-700" onclick={() => void saveEdit()}>Save</button>
			</div>
		</div>
	</div>
{/if}

<!-- Mark action sheet: one tap on a highlight. Same dialog standard as
	NoteActionsMenu (backdrop fade, panel fly, Escape + backdrop close). -->
{#if markMenu}
	<div
		class="fixed inset-0 z-40 grid place-items-end bg-stone-900/40 backdrop-blur-md dark:bg-black/60 p-4 sm:place-items-center"
		role="dialog"
		aria-modal="true"
		aria-label="Mark actions"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) markMenu = null; }}
		onkeydown={handleMarkMenuKeydown}
		transition:fade={{ duration: motionMs(BACKDROP_MS) }}
	>
		<div class="w-full max-w-sm rounded-2xl bg-white p-2 shadow-xl dark:bg-stone-900" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
			<div class="px-3.5 pb-2 pt-3">
				<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">{markLabel(markKind(markMenu))}</h2>
				<p class="mt-0.5 line-clamp-2 text-xs italic text-stone-500 dark:text-stone-400">{markMenu.excerpt || 'Selected text'}</p>
				{#if markMenu.note}<p class="mt-1 line-clamp-2 text-xs text-stone-600 dark:text-stone-300">{markMenu.note}</p>{/if}
			</div>
			<div class="flex flex-col">
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
					onclick={markMenuEdit}
				><Pencil class="h-4 w-4" /> {markMenu.note ? 'Edit note' : 'Add note'}<Kbd keys={[ACTION_MENU_KEYS.bookHighlight.edit.toUpperCase()]} /></button>
				<button
					type="button"
					class="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
					onclick={markMenuDelete}
				><Trash2 class="h-4 w-4" /> Delete {markLabel(markKind(markMenu)).toLowerCase()}</button>
			</div>
		</div>
	</div>
{/if}
