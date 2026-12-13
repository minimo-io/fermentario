<script lang="ts">
	import { onMount } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import type { Snippet } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { setContext, untrack } from 'svelte';
	import { APP_KEY, type AppContext } from '$lib/app-context';
	import type { Note, NoteKind } from '$lib/types';
	import Settings from '@lucide/svelte/icons/settings';
	import SettingsModal from '$lib/components/SettingsModal.svelte';
	import { NotePager, type NotesPage } from '$lib/note-pager.svelte';
	import { loading } from '$lib/loading.svelte';
	import { nostrAccount } from '$lib/nostr.svelte';
	import { nostrBackup } from '$lib/nostr-backup.svelte';
	import { miniApps } from '$lib/mini-apps.svelte';
	import { timeTracker } from '$lib/time-tracker.svelte';
	import TimeTrackerBar from '$lib/components/TimeTrackerBar.svelte';
	import { showToast } from '$lib/toast.svelte';
	import { invalidateTagChoices } from '$lib/tag-suggest';
	import { tagColors } from '$lib/tag-colors.svelte';
	import RestoreOverlay from '$lib/components/RestoreOverlay.svelte';
	import Grid3x3 from '@lucide/svelte/icons/grid-3x3';
	import House from '@lucide/svelte/icons/house';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Quote from '@lucide/svelte/icons/quote';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import X from '@lucide/svelte/icons/x';
	import CircleHelp from '@lucide/svelte/icons/circle-help';
	import Search from '@lucide/svelte/icons/search';
	import Tags from '@lucide/svelte/icons/tags';
	import { search } from '$lib/search.svelte';
	import { help } from '$lib/help.svelte';
	import { renderMotto } from '$lib/note-links';
	import SectionBar from '$lib/components/SectionBar.svelte';
	import CollapsibleSection from '$lib/components/CollapsibleSection.svelte';
	import HoldingsCarousel from '$lib/components/HoldingsCarousel.svelte';
	import MarketCard from '$lib/components/MarketCard.svelte';
	import TradingStrip from '$lib/components/TradingStrip.svelte';
	import { tradingStrip } from '$lib/trading-strip.svelte';
	import { fmtCurrency } from '$lib/currency';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import type { AdminConfig, Holding, HoldingAction, HoldingsSummary, HoldingCategory } from '$lib/types';
import { SECTIONS, FIXED_SECTIONS, DEFAULT_SECTION_ORDER, sanitizeSectionOrder, type SectionId } from '$lib/sections';
import { speakText, type SpeechLang } from '$lib/speech';
	import { DEFAULT_CONTENT_WIDTH, contentWidthClass, sanitizeContentWidth } from '$lib/display';
	import { DEFAULT_THEME, applyTheme, sanitizeTheme, type Theme } from '$lib/theme';
import type { RestorePhase } from '$lib/components/RestoreOverlay.svelte';
import { drafts } from '$lib/drafts.svelte';
import { urgentTasks } from '$lib/urgent-tasks.svelte';
import { connectivity } from '$lib/connectivity.svelte';
import { offlineNotes } from '$lib/offline-notes.svelte';

	// The market rail belongs to the section views. Heatmaps, tags, a single
	// note or task and Diagnostics open without investment numbers.
	const MARKET_SECTIONS = new Set([
		'/admin/notes',
		'/admin/todo',
		'/admin/principles',
		'/admin/influences',
		'/admin/stocks',
		'/admin/businesses/cubiq'
	]);
	const showMarket = $derived(
		MARKET_SECTIONS.has(page.url.pathname) ||
			/^\/admin\/todo\/[^/]+\/?$/.test(page.url.pathname) ||
			page.url.pathname.startsWith('/admin/businesses/trading')
	);

	let heatmapLoading = $derived(navigating.to?.url.pathname === '/admin/heatmap');
	let tagsLoading = $derived(navigating.to?.url.pathname === '/admin/tags');

let showSettings = $state(false);
let showSloganModal = $state(false);
let settingsTab = $state<'general' | 'security' | 'agents' | 'voice' | 'trading' | 'nostr' | 'notifications' | 'database'>('general');
type Lang = 'en' | 'es' | 'pt';
type LangConfig = { entriesLang: Lang; voiceURI: string; sections: string[]; contentWidth: string; theme: Theme; notePreview: boolean };
const DEFAULT_CONFIG: LangConfig = { entriesLang: 'en', voiceURI: '', sections: DEFAULT_SECTION_ORDER, contentWidth: DEFAULT_CONTENT_WIDTH, theme: DEFAULT_THEME, notePreview: false };
let config = $state<LangConfig>(DEFAULT_CONFIG);
function saveConfig(p: Partial<LangConfig>) {
	config = { ...config, ...p };
	if (p.theme !== undefined) applyTheme(p.theme);
	if (typeof localStorage !== 'undefined') localStorage.setItem('fermentario.config', JSON.stringify(config));
}
	async function saveReminder(value: string, mantraNoteId: string | null): Promise<void> {
		const res = await fetch('/api/config/admin', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ motto: value, mantraNoteId })
		});
		const d = (await res.json().catch(() => null)) as { error?: string; adminConfig?: AdminConfig } | null;
		if (!res.ok || !d?.adminConfig) throw new Error(d?.error ?? 'Failed to save the reminder.');
		adminConfig = d.adminConfig;
	}
	const pager = new NotePager();
	pager.timeline = true;
	pager.featured = 'exclude';
	let notes = $derived(pager.notes);
	let featured = $state<Note[]>([]);
	let featuredOffline = $state(false);
	type Props = { data: { adminConfig: AdminConfig; journalId: string }; children: Snippet };
	let { data, children }: Props = $props();
	// The draft store must know its journal before any child renders, so the
	// edit page can read a local draft synchronously.
	// svelte-ignore state_referenced_locally
	drafts.start(data.journalId);
	// The reminder is journal data loaded by +layout.server.ts.
	// svelte-ignore state_referenced_locally
	let adminConfig = $state<AdminConfig>(data.adminConfig);

	/** Standalone pages keep their own controls and content, without the admin
	 *  shell. EPUB readers also use the full viewport. */
	const heatmapPage = $derived(/^\/admin\/heatmap\/?$/.test(page.url.pathname));
	const tagsPage = $derived(/^\/admin\/tags(?:\/[^/]+)?\/?$/.test(page.url.pathname));
	const barePage = $derived(
		page.url.pathname.startsWith('/admin/book/') ||
			heatmapPage ||
			tagsPage ||
			/^\/admin\/(?:notes|principles)\/[^/]+(?:\/edit)?\/?$/.test(page.url.pathname) ||
			/^\/admin\/todo\/task\/[^/]+\/?$/.test(page.url.pathname)
	);

	/** The URL is the section: no view state, no sessionStorage to restore.
	 *  A route that is not a section (for example /admin/diagnostics) must
	 *  return null instead of falling back to Notes: a false
	 *  fallback selects the Notes pill and shows its composer on another page. */
	const section = $derived.by((): SectionId | null => {
		const parts = page.url.pathname.split('/');
		const seg = (parts[1] === 'admin' ? (parts[2] ?? '') : (parts[1] ?? '')).toLowerCase();
		const ids = SECTIONS.map((s) => s.id);
		return (ids as string[]).includes(seg) ? (seg as SectionId) : null;
	});
	const orderedSections = $derived(
		sanitizeSectionOrder(config.sections)
			.map((id) => SECTIONS.find((s) => s.id === id))
			.filter((s) => s !== undefined)
	);
	const fixedSections = $derived(
		FIXED_SECTIONS.map((id) => SECTIONS.find((s) => s.id === id)).filter((s) => s !== undefined)
	);
	const contentClass = $derived(contentWidthClass(config.contentWidth));
	function selectSection(id: SectionId) {
		void goto(`/admin/${id}`);
	}

	// Section shortcuts are a two-key sequence: `G` then `1…5`, with an
	// 800 ms pending window. Modifier chords are out: Ctrl/⌘ + digits belong
	// to the browser tab bar and collide with macOS screen capture, so a
	// sequence is the safe option here. New-note shortcuts are handled in the
	// root layout.
	let pendingSectionKey = $state(false);
	let pendingSectionTimer: ReturnType<typeof setTimeout> | undefined;
	function handleViewShortcut(e: KeyboardEvent) {
		if (search.open) return;
		const t = e.target as HTMLElement | null;
		if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
		if (e.isComposing) return;
		if (pendingSectionKey) {
			clearTimeout(pendingSectionTimer);
			pendingSectionTimer = undefined;
			pendingSectionKey = false;
			const n = Number(e.key);
			if (!e.metaKey && !e.ctrlKey && !e.altKey && n >= 1 && n <= 5 && orderedSections[n - 1]) {
				selectSection(orderedSections[n - 1].id);
				e.preventDefault();
			}
			return;
		}
		if (e.metaKey || e.ctrlKey) return;
		if (!e.shiftKey && !e.altKey && (e.key === 'g' || e.key === 'G')) {
			pendingSectionKey = true;
			pendingSectionTimer = setTimeout(() => (pendingSectionKey = false), 800);
		}
	}

	let restoreName = $state('');
	let restorePhase = $state<RestorePhase | null>(null);
	let restoreError = $state('');
	let restoreWarning = $state('');
	let restoreElapsed = $state(0);
	let restoreTimer: ReturnType<typeof setInterval> | undefined;
	type RestoreCounts = {
		notes: number;
		tags: number;
		todoGroups: number;
		todoItems: number;
		principles: number;
		holdings: number;
		goals: number;
		stocks: number;
		books: number;
	};

	function closeRestore() {
		restorePhase = null;
		restoreError = '';
		restoreWarning = '';
		restoreName = '';
	}

	// Temporary overflow hunt: `?debug=overflow` outlines every element
	// sticking out of the viewport and lists it below. Removed once the
	// trading-view shift is identified.
	let overflowHits = $state<string[]>([]);
	let overflowOn = $state(false);

	$effect(() => {
		let first: ReturnType<typeof setTimeout> | undefined;
		let timer: ReturnType<typeof setInterval> | undefined;
		try {
			if (new URLSearchParams(window.location.search).get('debug') !== 'overflow') return;
			overflowOn = true;
			const scan = () => {
				const vw = window.innerWidth;
				const hits = [`viewport ${vw}px — red = wider than this`];
				document.querySelectorAll('main *').forEach((node) => {
					if (!(node instanceof HTMLElement)) return;
					const r = node.getBoundingClientRect();
					if (r.right > vw + 1 || r.left < -1) {
						node.style.outline = '2px solid red';
						const cls = typeof node.className === 'string' ? node.className.split(/\s+/).slice(0, 4).join('.') : '';
						hits.push(`${node.tagName.toLowerCase()}${cls ? '.' + cls : ''} w=${Math.round(r.width)} l=${Math.round(r.left)} r=${Math.round(r.right)}`);
					}
				});
				overflowHits = hits.slice(0, 30);
			};
			first = setTimeout(scan, 1500);
			timer = setInterval(scan, 3000);
		} catch {
			// Diagnostics never break the page.
		}
		return () => {
			clearTimeout(first);
			clearInterval(timer);
		};
	});

	async function runRestoreRequest(
		name: string,
		initialPhase: RestorePhase,
		sendRequest: () => Promise<Response>
	) {
		showSettings = false;
		if (!page.url.pathname.startsWith('/admin/notes')) void goto('/admin/notes');
		restoreName = name;
		restoreError = '';
		restoreWarning = '';
		restorePhase = initialPhase;
		const started = Date.now();
		restoreElapsed = 0;
		restoreTimer = setInterval(() => (restoreElapsed = Math.floor((Date.now() - started) / 1000)), 1000);
		try {
			const res = await sendRequest();
			if (!res.ok) {
				const data = (await res.json().catch(() => null)) as { error?: string } | null;
				throw new Error(data?.error ?? 'Restore failed.');
			}
			if (!res.body) throw new Error('The server did not answer.');
			const reader = res.body.getReader();
			const decoder = new TextDecoder();
			let buffer = '';
			let counts: RestoreCounts | null = null;
			let completed = false;
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				const events = buffer.split('\n\n');
				buffer = events.pop() ?? '';
				for (const e of events) {
					for (const line of e.split('\n')) {
						if (!line.startsWith('data: ')) continue;
						const d = JSON.parse(line.slice(6)) as {
							phase?: RestorePhase;
							error?: string;
							done?: boolean;
							counts?: RestoreCounts;
							warning?: string;
						};
						if (d.error) throw new Error(String(d.error));
						if (d.phase) restorePhase = d.phase;
						if (d.warning) restoreWarning = String(d.warning);
						if (d.done) {
							restorePhase = 'done';
							counts = d.counts ?? null;
							completed = true;
						}
					}
				}
			}
			if (!completed) throw new Error('The server stopped before the restore finished.');
			pager.reset();
			await invalidate('app:notes');
			await tagColors.reload();
			invalidateTagChoices();
			const summary = `Journal restored — ${counts?.notes ?? 0} notes, ${counts?.todoItems ?? 0} tasks, ${counts?.principles ?? 0} principles, ${counts?.holdings ?? 0} holdings, ${counts?.goals ?? 0} goals, ${counts?.stocks ?? 0} stock items, ${counts?.books ?? 0} books.`;
			showToast(
				restoreWarning ? `${summary} ${restoreWarning}` : summary,
				restoreWarning ? 'error' : 'success'
			);
			setTimeout(closeRestore, 2500);
		} catch (e) {
			restoreError = (e as Error)?.message ?? 'Restore failed.';
		} finally {
			clearInterval(restoreTimer);
			restoreTimer = undefined;
		}
	}

	function runRestore(file: File) {
		const body = new FormData();
		body.append('file', file);
		void runRestoreRequest(file.name, 'uploading', () =>
			fetch('/api/import', { method: 'POST', body })
		);
	}

	function runListedBackupRestore(backupName: string) {
		void runRestoreRequest(backupName, 'validating', () =>
			fetch(`/api/database/backups/${encodeURIComponent(backupName)}/restore`, {
				method: 'POST'
			})
		);
	}
	// The notes route load owns the first page. Merge it here, in the layout
	// that owns the pager, instead of exposing a pager method through the
	// context: a page must never call a method the shell might not have. An
	// old hot-reloaded layout without `applyPage` crashed the page otherwise.
	// `untrack` is required: `applyPage` reads and writes the pager state, so
	// tracking it would make this effect re-run itself forever.
	$effect(() => {
		if (page.route.id !== '/admin/notes') return;
		const loaded = page.data as unknown as NotesPage & {
			publishedOnly?: boolean;
			importantOnly?: boolean;
			noteTypes?: NoteKind[] | null;
		};
		if (!Array.isArray(loaded.notes)) return;
		const key = [
			loaded.publishedOnly ? 'published' : '',
			loaded.importantOnly ? 'important' : '',
			loaded.noteTypes && loaded.noteTypes.length > 0 && loaded.noteTypes.length < 3
				? `types:${loaded.noteTypes.join(',')}`
				: ''
		].filter(Boolean).join(':') || 'all';
		untrack(() => pager.applyPage(loaded, key));
	});

	$effect(() => {
		void tagColors.load();
		void loadHoldings();
		// The strip owns its own 60-second reload and goal alerts, so the
		// collapsed Trading section still shows its totals.
		tradingStrip.start();
		void nostrAccount.load();
		void timeTracker.load();
		miniApps.loadUsage();
	});

	$effect(() => {
		if (!connectivity.initialized) return;
		void connectivity.online;
		const sloganIds = adminConfig.links.filter((link) => link.kind === 'note').map((link) => link.id);
		const mantraId = adminConfig.mantraNoteId;
		void (async () => {
			await offlineNotes.activate(data.journalId, sloganIds, mantraId);
			await loadFeatured();
		})();
	});

	// The backup runs on page load when an account exists, and the moment one is
	// configured. No account means no request.
	$effect(() => {
		if (nostrAccount.loaded && nostrAccount.configured) void nostrBackup.start();
	});

	// Holdings auto-refresh: every 5 minutes while the tab is visible. Quiet
	// and forced — without force the server would answer from its daily cache
	// and the spinner would update nothing. The guard skips hidden tabs and
	// in-flight refreshes; any manual refresh restarts the clock. onMount,
	// not $effect: the tick reads refresh state that must not re-arm the
	// timer on every refresh.
	onMount(() => {
		void urgentTasks.load();
		if (typeof document === 'undefined') return;
		const onThemeChange = (event: Event) => {
			const theme = sanitizeTheme((event as CustomEvent<unknown>).detail);
			config = { ...config, theme };
		};
		window.addEventListener('fermentario:theme-change', onThemeChange);
		const tick = () => {
			if (document.hidden) return;
			if (holdingsRefreshing) return;
			if (Date.now() - lastHoldingsRefresh < HOLDINGS_AUTO_MS) return;
			void refreshHoldings(true, true);
		};
		const timer = setInterval(tick, 30_000);
		const onVisible = () => {
			if (!document.hidden) tick();
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('fermentario:theme-change', onThemeChange);
		};
	});

	$effect(() => {
	if (typeof localStorage === 'undefined') return;
	const raw = localStorage.getItem('fermentario.config');
	if (!raw) return;
	try {
		const p = JSON.parse(raw) as Partial<LangConfig>;
		if (p.entriesLang === 'en' || p.entriesLang === 'es' || p.entriesLang === 'pt') {
			const theme = sanitizeTheme(p.theme);
			config = {
				entriesLang: p.entriesLang as Lang,
				voiceURI: typeof p.voiceURI === 'string' ? p.voiceURI : '',
					sections: sanitizeSectionOrder(p.sections),
					contentWidth: sanitizeContentWidth(p.contentWidth),
					theme,
					notePreview: p.notePreview === true
			};
			applyTheme(theme);
		}
	} catch {}
});

	async function loadFeatured() {
		try {
			const res = await loading.track(fetch('/api/notes?limit=100&featured=only&includeHighlights=1'));
			if (!res.ok) throw new Error('Failed to load featured notes.');
			const d = await res.json();
			featured = Array.isArray(d.notes) ? d.notes : [];
			featuredOffline = false;
			void offlineNotes.sync(featured);
		} catch (e) {
			featured = await offlineNotes.getNotes('featured', data.journalId);
			featuredOffline = true;
			if (connectivity.online) showToast((e as Error)?.message ?? 'Failed to load featured notes.');
		}
	}

	async function handleFeature(n: Note) {
		try {
			const res = await loading.track(fetch(`/api/notes/${n.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ featured: !n.featured })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to update note.');
			const saved = d.note as Note;
			if (saved.featured) {
				pager.remove(n.id);
				featured = [saved, ...featured.filter((f) => f.id !== saved.id)];
			} else {
				// Back into the chronological list at the top; the next full
				// load restores the exact position. Never refetch here: that
				// collapses accumulated pages and loses the scroll position.
				featured = featured.filter((f) => f.id !== saved.id);
				pager.prepend(saved);
			}
			void offlineNotes.refreshPack();
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to update note.');
		}
	}

	async function handlePublish(n: Note) {
		try {
			const res = await loading.track(fetch(`/api/notes/${n.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ published: !n.published })
			}));
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to update note.');
			const saved = d.note as Note;
			// The published-only filter loses an unpublished note immediately.
			if (page.url.searchParams.get('published') === 'only' && !saved.published) pager.remove(saved.id);
			else pager.patch(saved);
			featured = featured.map((f) => (f.id === saved.id ? saved : f));
			showToast(saved.published ? 'Note published.' : 'Note unpublished.', 'success');
			void offlineNotes.saveCopy(saved);
			void invalidate('app:notes');
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to update note.');
		}
	}

	async function handleImportant(n: Note): Promise<Note> {
		const res = await loading.track(fetch(`/api/notes/${n.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ important: !n.important })
		}));
		const d = await res.json();
		if (!res.ok) throw new Error(d?.error ?? 'Failed to update note.');
		const saved = d.note as Note;
		if (page.url.searchParams.get('important') === 'only' && !saved.important) {
			pager.remove(saved.id);
			pager.comments = pager.comments.filter((comment) => comment.note_id !== saved.id);
		} else {
			pager.patch(saved);
		}
		featured = featured.map((item) => item.id === saved.id ? saved : item);
		showToast(saved.important ? 'Note marked important.' : 'Importance removed.', 'success');
		void offlineNotes.saveCopy(saved);
		void invalidate('app:notes');
		return saved;
	}

	async function handleToggleComments(n: Note) {
		const res = await loading.track(fetch(`/api/notes/${n.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ commentsEnabled: !(n.commentsEnabled ?? true) })
		}));
		const d = await res.json();
		if (!res.ok) throw new Error(d?.error ?? 'Could not save note settings.');
		const saved = d.note as Note;
		pager.patch(saved);
		featured = featured.map((f) => (f.id === saved.id ? saved : f));
		void offlineNotes.saveCopy(saved);
	}

	function handleCover(n: Note, coverId: string | null) {
		pager.patch({ ...n, coverId });
		featured = featured.map((f) => (f.id === n.id ? { ...f, coverId } : f));
		void offlineNotes.saveCopy({ ...n, coverId });
	}

	let holdings = $state<HoldingsSummary | null>(null);
	let holdingsRefreshing = $state(false);
	let marketRefreshing = $state(false);
	let refreshingTicker = $state<string | null>(null);
	let confirmingHolding = $state<Holding | null>(null);
	let holdingsAutoRefreshed = false;
	let lastHoldingsRefresh = $state(0);
	const HOLDINGS_AUTO_MS = 5 * 60 * 1000;

	async function loadHoldings() {
		try {
			const d = await (await fetch('/api/holdings')).json();
			if (!Array.isArray(d.holdings)) return;
			holdings = d as HoldingsSummary;
			// Every non-cash quote comes from the market: ask on load, once
			// per session. The server answers from cache until a quote is a
			// day old, so this costs one request, not one network fetch.
			if (
				!holdingsAutoRefreshed &&
				holdings.holdings.some((h) => h.category !== 'cash' && (h.priceAuto || h.price === null))
			) {
				holdingsAutoRefreshed = true;
				void refreshHoldings(true);
			}
		} catch {
			showToast('Failed to load holdings.');
		}
	}

	async function createHolding(h: { ticker: string; amount: number; avgPrice: number | null; currency: string; category: HoldingCategory; bank: string; country: string }): Promise<boolean> {
		try {
			const res = await fetch('/api/holdings', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(h)
			});
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to add holding.');
			holdings = d.summary as HoldingsSummary;
			// New tickers start with no quote; fill it without blocking the
			// modal or showing a toast. The daily cache still applies.
			void refreshHoldings(true);
			return true;
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to add holding.');
			return false;
		}
	}

	async function updateHolding(
		id: string,
		patch: { ticker: string; avgPrice: number | null; currency: string; category: HoldingCategory; bank: string; country: string }
	): Promise<boolean> {
		try {
			const res = await fetch(`/api/holdings/${id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(patch)
			});
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to update holding.');
			holdings = d.summary as HoldingsSummary;
			// A ticker or category change clears the quote; fetch the new one
			// quietly. Amount-only edits stay served from the cache.
			void refreshHoldings(true);
			return true;
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to update holding.');
			return false;
		}
	}

	async function loadHoldingActions(id: string): Promise<HoldingAction[] | null> {
		try {
			const res = await fetch(`/api/holdings/${id}/actions`);
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to load actions.');
			return Array.isArray(d.actions) ? (d.actions as HoldingAction[]) : null;
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to load actions.');
			return null;
		}
	}

	async function recordHoldingAction(
		id: string,
		kind: 'buy' | 'sell',
		amount: number,
		price: number | null
	): Promise<{ ok: boolean; error?: string; actions?: HoldingAction[] }> {
		try {
			const res = await fetch(`/api/holdings/${id}/actions`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ kind, amount, price })
			});
			const d = await res.json();
			if (!res.ok) return { ok: false, error: d?.error ?? 'Failed to record the action.' };
			if (d.summary) holdings = d.summary as HoldingsSummary;
			return { ok: true, actions: Array.isArray(d.actions) ? (d.actions as HoldingAction[]) : undefined };
		} catch {
			return { ok: false, error: 'Failed to record the action.' };
		}
	}

	async function updateGoals(
		pct: { btc: number; fii: number; cash: number },
		values: { btc: number | null; fii: number | null; cash: number | null }
	): Promise<boolean> {
		try {
			const res = await fetch('/api/holdings/goals', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ pct, values })
			});
			const d = await res.json();
			if (!res.ok) throw new Error(d?.error ?? 'Failed to save goals.');
			holdings = d.summary as HoldingsSummary;
			return true;
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to save goals.');
			return false;
		}
	}

	async function deleteHolding(h: Holding) {
		try {
			const res = await fetch(`/api/holdings/${h.id}`, { method: 'DELETE' });
			if (!res.ok) throw new Error('Failed to delete holding.');
			holdings = ((await res.json()).summary ?? null) as HoldingsSummary | null;
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to delete holding.');
		}
	}

	async function refreshHoldings(quiet = false, force = false) {
		if (holdingsRefreshing) return;
		holdingsRefreshing = true;
		// Every refresh — manual or automatic — moves the 5-minute auto tick
		// out, so a manual tap is never followed by a duplicate auto fetch.
		lastHoldingsRefresh = Date.now();
		try {
			const res = await fetch('/api/holdings', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(force ? { force: true } : {})
			});
			const d = await res.json();
			if (d.summary) holdings = d.summary as HoldingsSummary;
			if (d.error && !quiet) showToast(`Prices not refreshed — ${d.error}. Showing cached values.`);
		} catch {
			if (!quiet) showToast('Prices not refreshed — showing cached values.');
		} finally {
			holdingsRefreshing = false;
		}
	}

	/** One global update for the Market card: holdings plus every open
	 *  trading ticker in a single tap. */
	async function refreshMarket() {
		if (marketRefreshing) return;
		marketRefreshing = true;
		// The shared quote run counts as a manual refresh for the auto tick.
		lastHoldingsRefresh = Date.now();
		try {
			const res = await fetch('/api/market/refresh', { method: 'POST' });
			const d = await res.json();
			if (d.summary) holdings = d.summary as HoldingsSummary;
			if (Array.isArray(d.errors) && d.errors.length > 0) {
				showToast(`Updated with warnings — ${d.errors.join('; ')}. Showing cached values where it failed.`);
			}
			try {
				window.dispatchEvent(new CustomEvent('trading:changed'));
			} catch {}
		} catch {
			showToast('Update failed — showing cached values.');
		} finally {
			marketRefreshing = false;
		}
	}

	/** One ticker, one fetch: update its auto-priced holding and its trading
	 *  quote. The global updater stays a separate multi-ticker path. */
	async function refreshTicker(ticker: string) {
		const t = ticker.trim().toUpperCase();
		if (!t || refreshingTicker) return;
		refreshingTicker = t;
		lastHoldingsRefresh = Date.now();
		try {
			const res = await fetch('/api/quotes/refresh', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ticker: t })
			});
			const d = await res.json();
			if (d.summary) holdings = d.summary as HoldingsSummary;
			if (d.ok) {
				showToast(`${t} updated${d.source ? ` · ${d.source}` : ''}.`, 'success');
				try {
					window.dispatchEvent(new CustomEvent('trading:changed'));
				} catch {}
			} else {
				showToast(`${t} not updated — ${d.error ?? 'no quote'}. Showing cached values.`);
			}
		} catch {
			showToast(`${t} not updated — showing cached values.`);
		} finally {
			refreshingTicker = null;
		}
	}

	function handleDelete(id: string) {
		drafts.clear('note', id);
		loading.track(fetch(`/api/notes/${id}`, { method: 'DELETE' }))
			.then((r) => {
				if (!r.ok) throw new Error('Failed to delete note.');
				return r.json();
			})
			.then(() => {
				pager.remove(id);
				pager.comments = pager.comments.filter((c) => c.note_id !== id);
				featured = featured.filter((f) => f.id !== id);
				void offlineNotes.removeNote(id);
			})
			.catch((e) => showToast((e as Error)?.message ?? 'Failed to delete note.'));
	}

	async function removeTag(noteId: string, tag: string) {
		try {
			const res = await loading.track(fetch(
				`/api/notes/${noteId}/tags/${encodeURIComponent(tag)}`,
				{ method: 'DELETE' }
			));
			if (!res.ok) throw new Error('Failed to remove the tag.');
			const note = notes.find((n) => n.id === noteId);
			if (!note) return;
			// Always patch, even when no tags remain. Removing the row is the
			// tag page's behavior (the note no longer matches its filter);
			// on the timeline the note stays with an empty tag list.
			pager.patch({ ...note, tags: (note.tags ?? []).filter((t) => t !== tag) });
			featured = featured.map((f) =>
				f.id === noteId ? { ...f, tags: (f.tags ?? []).filter((t) => t !== tag) } : f
			);
			const saved = pager.notes.find((item) => item.id === noteId) ?? featured.find((item) => item.id === noteId);
			if (saved) void offlineNotes.saveCopy(saved);
		} catch (e) {
			showToast((e as Error)?.message ?? 'Failed to remove the tag.');
		}
	}

	async function handleEdit(id: string, content: string, video?: string, createdAt?: number, title?: string, icon?: string, kind?: NoteKind): Promise<Note> {
		const body: { content: string; video?: string; created_at?: number; title?: string; icon?: string; kind?: NoteKind } = { content };
		if (video !== undefined) body.video = video;
		if (createdAt !== undefined) body.created_at = createdAt;
		if (title !== undefined) body.title = title;
		if (icon !== undefined) body.icon = icon;
		if (kind !== undefined) body.kind = kind;
		const res = await loading.track(fetch(`/api/notes/${id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		}));
		const d = await res.json();
		if (!res.ok) throw new Error(d?.error ?? 'Failed to save note.');
		const note = d.note as Note;
		const wasLoaded = pager.notes.some((n) => n.id === note.id);
		if (wasLoaded && !pager.replaceSorted(note)) {
			showToast('Note saved. Scroll down to find it.', 'success');
		}
		featured = featured
			.map((f) => (f.id === note.id ? note : f))
			.sort((a, b) => b.created_at - a.created_at);
		void offlineNotes.saveCopy(note);
		void offlineNotes.refreshPack();
		invalidateTagChoices();
		return note;
	}

	async function handleToggleMonospace(n: Note) {
		const res = await loading.track(fetch(`/api/notes/${n.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ monospace: !n.monospace })
		}));
		const d = await res.json();
		if (!res.ok) throw new Error(d?.error ?? 'Could not save note settings.');
		const saved = d.note as Note;
		pager.patch(saved);
		featured = featured.map((item) => item.id === saved.id ? saved : item);
		void offlineNotes.saveCopy(saved);
	}

	function changeCommentCount(id: string, delta: number) {
		const update = (n: Note) => n.id === id ? { ...n, commentCount: Math.max(0, (n.commentCount ?? 0) + delta) } : n;
		pager.notes = pager.notes.map(update);
		featured = featured.map(update);
	}

	setContext(APP_KEY, {
		notes: {
			refreshTimeline: () => invalidate('app:notes'),
			get comments() {
				return pager.comments;
			},
			onCommentAdded(note, comment) {
				pager.comments = [comment, ...pager.comments.filter((c) => c.id !== comment.id)];
				changeCommentCount(note.id, 1);
				void offlineNotes.addComment(note.id, comment);
			},
			onCommentEdited(comment) {
				pager.comments = pager.comments.map((c) => c.id === comment.id ? comment : c);
				void offlineNotes.editComment(comment.note_id, comment);
			},
			onCommentDeleted(noteId, commentId) {
				pager.comments = pager.comments.filter((c) => c.id !== commentId);
				changeCommentCount(noteId, -1);
				void offlineNotes.deleteComment(noteId, commentId);
			},
			get featured() {
				return featured;
			},
			get featuredOffline() {
				return featuredOffline;
			},
			get notes() {
				return notes;
			},
			get hasMore() {
				return pager.hasMore;
			},
			get loadingMore() {
				return pager.loading;
			},
			onLoadMore: () => pager.loadMore(),
			onDeleteNote: handleDelete,
			onEditNote: handleEdit,
			onToggleMonospace: handleToggleMonospace,
			onFeatureNote: handleFeature,
			onImportantNote: handleImportant,
			onPublishNote: handlePublish,
			onToggleComments: handleToggleComments,
			onCoverNote: handleCover,
			onRemoveTag: removeTag
		},
		display: {
			get lang() {
				return config.entriesLang;
			},
			get widthClass() {
				return contentClass;
			}
		},
		market: {
			onRefreshTicker: (ticker: string) => void refreshTicker(ticker),
			get refreshingTicker() {
				return refreshingTicker;
			}
		},
		onError: (message: string) => showToast(message)
	} satisfies AppContext);
</script>

<svelte:head>
	<title>fermentario</title>
</svelte:head>

<main class="min-h-dvh">
{#if urgentTasks.items.length > 0 && !heatmapPage && !tagsPage}
	<section
		class="mx-auto mb-3 {contentClass} px-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6"
		aria-label="Urgent tasks"
	>
		<div class="rounded-2xl border border-rose-300/70 bg-rose-50/80 px-4 py-3 text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/35 dark:text-rose-100">
			<p class="mb-1 text-[11px] font-bold uppercase tracking-widest text-rose-700 dark:text-rose-300">Urgent</p>
			<ul class="space-y-1">
				{#each urgentTasks.items as item (item.id)}
					<li>
						<a
							href={`/admin/todo/task/${encodeURIComponent(item.id)}`}
							class="-mx-2 block rounded-lg px-2 py-1 text-sm font-medium leading-snug hover:bg-rose-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:hover:bg-rose-950/60"
						>{item.content}</a>
					</li>
				{/each}
			</ul>
		</div>
	</section>
{/if}
{#if barePage}
	{@render children()}
{:else}
	<div
		class="mx-auto min-w-0 overflow-x-hidden {contentClass} px-2 pt-[max(1rem,env(safe-area-inset-top))] pb-24 sm:px-6"
	>
		<TimeTrackerBar widthClass={contentClass} />
		<header class="mb-5">
			<div class="flex flex-wrap items-center gap-2">
				<a href="/admin/heatmap" aria-disabled={heatmapLoading} aria-busy={heatmapLoading} class="inline-flex items-center gap-1 rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 {heatmapLoading ? 'pointer-events-none opacity-40' : ''}">{#if heatmapLoading}<LoaderCircle class="h-3.5 w-3.5 animate-spin" />{:else}<Grid3x3 class="h-3.5 w-3.5" />{/if} Heatmaps</a>
				<a href="/admin/tags" aria-disabled={tagsLoading} aria-busy={tagsLoading} class="inline-flex items-center gap-1 rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 {tagsLoading ? 'pointer-events-none opacity-40' : ''}">{#if tagsLoading}<LoaderCircle class="h-3.5 w-3.5 animate-spin" />{:else}<Tags class="h-3.5 w-3.5" />{/if} Tags</a>
				<span class="ml-auto inline-flex items-center gap-2">
					<a
						href="/"
						class="grid h-7 w-7 place-items-center rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
						aria-label="Public homepage"
						title="Public homepage"
					><House class="h-3.5 w-3.5" /></a>
					<button
						type="button"
						class="grid h-7 w-7 place-items-center rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
						aria-label="Search"
						title="Search (Ctrl+K)"
						aria-haspopup="dialog"
						aria-keyshortcuts="Meta+K Control+K"
						onclick={() => search.openSearch()}
					><Search class="h-3.5 w-3.5" /></button>
					<button
						type="button"
						class="grid h-7 w-7 place-items-center rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
						aria-label="Help and shortcuts"
						title="Help and shortcuts"
						onclick={() => help.openModal()}
					><CircleHelp class="h-3.5 w-3.5" /></button>
					<button
						type="button"
						class="grid h-7 w-7 place-items-center rounded-full border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
						aria-label="Settings"
						onclick={() => (showSettings = true)}
					><Settings class="h-3.5 w-3.5" /></button>
				</span>
			</div>
		</header>

		{#if adminConfig.motto || adminConfig.mantraNoteId}
			<CollapsibleSection label="Slogan" storageKey="ferm:slogan-collapsed">
				{#snippet icon()}<Quote class="h-3.5 w-3.5" aria-hidden="true" />{/snippet}
				<section
					class="relative mb-4 rounded-2xl border border-amber-200/70 bg-amber-50/70 px-4 py-5 dark:border-amber-900/60 dark:bg-amber-950/30"
					aria-label="Reminder"
				>
					<div class="absolute right-4 top-3 flex items-center gap-2">
						{#if adminConfig.mantraNoteId}
							<a
								href={`/admin/notes/${adminConfig.mantraNoteId}`}
								title="Open the Mantra note"
								class="inline-flex items-center rounded-full border border-amber-500 bg-amber-500 px-3 py-1 text-xs font-semibold tracking-wide text-amber-950 shadow-md shadow-amber-900/20 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 dark:border-amber-300/70 dark:bg-amber-400 dark:text-amber-950 dark:shadow-amber-950/50 dark:hover:bg-amber-300"
							>Mantra</a>
						{/if}
						{#if adminConfig.motto}
							<button
								type="button"
								class="grid h-8 w-8 place-items-center rounded-full text-amber-800 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/50"
								aria-label="View slogan full screen"
								title="View full screen"
								onclick={() => (showSloganModal = true)}
							><Maximize2 class="h-4 w-4" /></button>
						{/if}
					</div>
					{#if adminConfig.motto}
						<div class="slogan-content whitespace-pre-line break-words text-center text-lg font-medium leading-snug text-amber-950 dark:text-amber-100 sm:text-xl">{@html renderMotto(adminConfig.motto, adminConfig.links)}</div>
					{/if}
				</section>
			</CollapsibleSection>
		{/if}
		{#if showSloganModal && adminConfig.motto}
			<div
				class="fixed inset-0 z-[70] overflow-y-auto bg-amber-50 dark:bg-amber-950"
				role="dialog"
				aria-modal="true"
				aria-label="Slogan"
				tabindex="-1"
				onkeydown={(event) => { if (event.key === 'Escape') showSloganModal = false; }}
				transition:fade={{ duration: motionMs(BACKDROP_MS) }}
			>
				<section class="relative flex min-h-dvh w-full flex-col bg-amber-50 px-6 pb-16 pt-24 dark:bg-amber-950 sm:px-12 sm:pb-20 sm:pt-28" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
					<div class="absolute right-4 top-4 flex items-center gap-2 sm:right-8 sm:top-8">
						{#if adminConfig.mantraNoteId}
							<a
								href={`/admin/notes/${adminConfig.mantraNoteId}`}
								class="inline-flex items-center rounded-full border border-amber-300/70 bg-amber-100/70 px-3 py-1.5 text-xs font-medium tracking-wide text-amber-950 hover:bg-amber-200/80 dark:border-amber-800 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-900"
							>Mantra</a>
						{/if}
						<button
							type="button"
							class="grid h-11 w-11 place-items-center rounded-full text-amber-900/70 hover:bg-amber-100 hover:text-amber-950 dark:text-amber-100/70 dark:hover:bg-amber-900/60 dark:hover:text-amber-50"
							aria-label="Close full-screen slogan"
							onclick={() => (showSloganModal = false)}
						><X class="h-5 w-5" /></button>
					</div>
					<div class="slogan-content my-auto mx-auto w-full max-w-5xl whitespace-pre-line break-words text-center font-serif text-[clamp(1.5rem,2.5vw,2.5rem)] font-normal leading-[1.5] tracking-[0.01em] text-amber-950 dark:text-amber-100">{@html renderMotto(adminConfig.motto, adminConfig.links)}</div>
				</section>
			</div>
		{/if}

		{#if showMarket}
		<section class="mb-4" aria-label="Market">
			<MarketCard refreshing={marketRefreshing} onRefresh={() => void refreshMarket()}>
				{#snippet tradingSummary()}
					{@const t = tradingStrip.totals}
					{#if t && t.count > 0}
						{t.count} · {fmtCurrency(t.now.USD ?? NaN, 'USD', 0)}{#if t.now.BRL !== null} · {fmtCurrency(t.now.BRL, 'BRL', 0)}{/if}{#if t.now.UYU !== null} · {fmtCurrency(t.now.UYU, 'UYU', 0)}{/if}
					{/if}
				{/snippet}
				{#snippet holdingsRail()}
					<HoldingsCarousel
						summary={holdings}
						bare
						onCreate={createHolding}
						onUpdate={updateHolding}
						onDelete={(h) => (confirmingHolding = h)}
						onLoadActions={loadHoldingActions}
						onRecordAction={recordHoldingAction}
						onGoals={updateGoals}
						onRefresh={(t) => void refreshTicker(t)}
						refreshingTicker={refreshingTicker}
					/>
				{/snippet}
				{#snippet tradingRail()}
					<TradingStrip
						bare
						onOpen={() => void goto('/admin/businesses/trading/b3')}
						onRefreshTicker={(t) => void refreshTicker(t)}
						refreshingTicker={refreshingTicker}
					/>
				{/snippet}
			</MarketCard>
		</section>
		{/if}

		<div class="mb-4" role="tablist" aria-label="Views">
			<SectionBar
				sections={orderedSections}
				fixed={fixedSections}
				active={section}
				onSelect={selectSection}
				onReorder={(ids) => saveConfig({ sections: ids })}
			/>
		</div>

		{@render children()}

		{#if overflowOn}
			<div class="fixed inset-x-0 bottom-0 z-[999] max-h-44 overflow-y-auto bg-black/90 p-2 font-mono text-[10px] leading-snug text-white">
				{#each overflowHits as h (h)}
					<p>{h}</p>
				{/each}
				{#if overflowHits.length <= 1}
					<p>no over-wide element found — shift is not element overflow</p>
				{/if}
			</div>
		{/if}

		{#if confirmingHolding}
			<ConfirmDialog
				title="Delete this holding?"
				message="{confirmingHolding.ticker} and its history leave the carousel. The notes stay."
				confirmLabel="Delete holding"
				cancelLabel="Cancel"
				confirmTone="danger"
				onConfirm={() => { const h = confirmingHolding; confirmingHolding = null; if (h) void deleteHolding(h); }}
				onCancel={() => (confirmingHolding = null)}
			/>
		{/if}

		{#if restorePhase}
			<RestoreOverlay
				fileName={restoreName}
				phase={restorePhase}
				elapsed={restoreElapsed}
				error={restoreError}
				onClose={closeRestore}
			/>
		{/if}

		{#if showSettings}
			<SettingsModal
				entriesLang={config.entriesLang}
				voiceURI={config.voiceURI}
				motto={adminConfig.motto}
				mantraNoteId={adminConfig.mantraNoteId}
				onSaveReminder={saveReminder}
				contentWidth={sanitizeContentWidth(config.contentWidth)}
				sections={orderedSections}
				theme={config.theme}
				notePreview={config.notePreview}
				onNotePreview={(notePreview) => saveConfig({ notePreview })}
				tab={settingsTab}
				onTab={(t) => (settingsTab = t)}
				onClose={() => (showSettings = false)}
				onSaveLanguages={(p) => saveConfig(p)}
				onVoice={(voiceURI) => saveConfig({ voiceURI })}
				onWidth={(w) => saveConfig({ contentWidth: w })}
				onSections={(ids) => saveConfig({ sections: ids })}
				onTheme={(t) => saveConfig({ theme: t })}
				onRestoreStart={runRestore}
				onRestoreBackupStart={runListedBackupRestore}
			/>
		{/if}

	</div>
{/if}
</main>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') { showSettings = false; if (showSloganModal) showSloganModal = false; } handleViewShortcut(e); }} />
