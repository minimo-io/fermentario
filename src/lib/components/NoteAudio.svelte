<script lang="ts">
	import { onMount } from 'svelte';
	import Download from '@lucide/svelte/icons/download';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';

	type Props = {
		audioId?: string | null;
		src?: string;
		variant?: 'row' | 'page' | 'preview';
	};
	let { audioId = null, src, variant = 'row' }: Props = $props();

	const audioSrc = $derived(src ?? (audioId ? `/api/notes/audio/${encodeURIComponent(audioId)}` : ''));
	const downloadSrc = $derived(
		audioId && variant !== 'preview' ? `/api/notes/audio/${encodeURIComponent(audioId)}?download=1` : null
	);
	const RATES = [1, 1.5, 2] as const;

	let anchorEl = $state<HTMLDivElement | null>(null);
	let playerEl = $state<HTMLDivElement | null>(null);
	let audioEl = $state<HTMLAudioElement | null>(null);

	let playing = $state(false);
	let muted = $state(false);
	let currentTime = $state(0);
	let duration = $state(0);
	let rateIndex = $state(0);
	let loadError = $state(false);

	let floating = $state(false);
	let slotHeight = $state(0);
	let floatTop = $state(12);
	let floatLeft = $state(0);
	let floatWidth = $state(0);

	const playbackRate = $derived(RATES[rateIndex] ?? 1);
	const progressPct = $derived(duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0);

	function syncDuration() {
		if (!audioEl) return;
		if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
			duration = audioEl.duration;
			return;
		}
		if (audioEl.seekable && audioEl.seekable.length > 0) {
			const end = audioEl.seekable.end(audioEl.seekable.length - 1);
			if (Number.isFinite(end) && end > 0) duration = end;
		}
	}

	function formatTime(sec: number): string {
		if (!Number.isFinite(sec) || sec < 0) return '0:00';
		const whole = Math.floor(sec);
		const m = Math.floor(whole / 60);
		const s = whole % 60;
		return `${m}:${String(s).padStart(2, '0')}`;
	}

	function measureTopClearance(): number {
		let top = 12;
		const obstacles = document.querySelectorAll<HTMLElement>('[data-fixed-top-obstacle]');
		for (const el of obstacles) {
			const r = el.getBoundingClientRect();
			if (r.width > 0 && r.height > 0 && r.bottom > 0) {
				top = Math.max(top, Math.ceil(r.bottom + 8));
			}
		}
		return top;
	}

	function updateDock() {
		if (variant !== 'page' || !anchorEl || !playerEl) {
			floating = false;
			return;
		}
		const clearance = measureTopClearance();
		const rect = anchorEl.getBoundingClientRect();
		if (rect.width === 0) return;
		if (rect.top < clearance) {
			if (!floating) {
				slotHeight = playerEl.offsetHeight;
			}
			floating = true;
			floatTop = clearance;
			floatLeft = rect.left;
			floatWidth = rect.width;
		} else {
			floating = false;
		}
	}

	onMount(() => {
		if (variant !== 'page') return;
		updateDock();
		const onScrollOrResize = () => updateDock();
		window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });
		window.addEventListener('resize', onScrollOrResize, { passive: true });
		const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onScrollOrResize) : null;
		if (ro && anchorEl) ro.observe(anchorEl);
		if (ro && playerEl) ro.observe(playerEl);
		return () => {
			window.removeEventListener('scroll', onScrollOrResize, { capture: true });
			window.removeEventListener('resize', onScrollOrResize);
			ro?.disconnect();
		};
	});

	let lastSrc = '';
	$effect(() => {
		if (audioSrc === lastSrc) return;
		lastSrc = audioSrc;
		playing = false;
		currentTime = 0;
		duration = 0;
		loadError = false;
	});

	$effect(() => {
		if (!audioEl) return;
		audioEl.playbackRate = playbackRate;
		audioEl.muted = muted;
		syncDuration();
	});

	async function togglePlay() {
		if (!audioEl || loadError) return;
		if (audioEl.paused) {
			try {
				await audioEl.play();
			} catch {
				loadError = true;
			}
		} else {
			audioEl.pause();
		}
	}

	function toggleMute() {
		muted = !muted;
		if (audioEl) audioEl.muted = muted;
	}

	function cycleRate() {
		rateIndex = (rateIndex + 1) % RATES.length;
		if (audioEl) audioEl.playbackRate = RATES[rateIndex]!;
	}

	function seek(event: Event) {
		if (!audioEl) return;
		const next = Number((event.currentTarget as HTMLInputElement).value);
		if (Number.isFinite(next)) {
			audioEl.currentTime = next;
			currentTime = next;
		}
	}
</script>

{#if audioSrc}
	<div
		bind:this={anchorEl}
		class="mb-2.5"
		style:min-height={floating && slotHeight > 0 ? `${slotHeight}px` : undefined}
	>
		<div
			bind:this={playerEl}
			class="flex items-center gap-2 rounded-2xl border px-3 py-2 transition-shadow duration-150 {floating
				? 'fixed z-30 border-stone-300/90 bg-white/95 shadow-lg shadow-stone-900/10 backdrop-blur-md dark:border-stone-700/90 dark:bg-stone-900/95 dark:shadow-black/40'
				: 'border-stone-200/90 bg-stone-50/90 dark:border-stone-800 dark:bg-stone-950/60'}"
			style:top={floating ? `${floatTop}px` : undefined}
			style:left={floating ? `${floatLeft}px` : undefined}
			style:width={floating ? `${floatWidth}px` : undefined}
			role="region"
			aria-label="Note audio player"
		>
			<audio
				bind:this={audioEl}
				src={audioSrc}
				preload="metadata"
				onplay={() => (playing = true)}
				onplaying={() => { playing = true; syncDuration(); }}
				onpause={() => (playing = false)}
				onended={() => (playing = false)}
				ontimeupdate={() => {
					if (!audioEl) return;
					currentTime = audioEl.currentTime;
					syncDuration();
				}}
				onloadedmetadata={syncDuration}
				ondurationchange={syncDuration}
				oncanplay={syncDuration}
				onprogress={syncDuration}
				onerror={() => { playing = false; loadError = true; }}
			></audio>

			<button
				type="button"
				class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
				aria-label={playing ? 'Pause audio' : 'Play audio'}
				disabled={loadError}
				onclick={() => void togglePlay()}
			>
				{#if playing}
					<Pause class="h-3.5 w-3.5 fill-current" />
				{:else}
					<Play class="h-3.5 w-3.5 translate-x-px fill-current" />
				{/if}
			</button>

			{#if loadError}
				<span class="min-w-0 flex-1 truncate text-xs text-rose-600 dark:text-rose-400">Audio unavailable</span>
			{:else}
				<span class="shrink-0 text-[11px] font-medium tabular-nums text-stone-500 dark:text-stone-400">
					{formatTime(currentTime)}
				</span>
				<div class="group relative flex h-5 min-w-0 flex-1 items-center">
					<div class="pointer-events-none h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
						<div class="h-full bg-stone-900 dark:bg-stone-100" style:width="{progressPct}%"></div>
					</div>
					{#if duration > 0}
						<span
							class="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-stone-900 shadow-sm transition-transform group-hover:scale-110 dark:bg-stone-100"
							style:left="{progressPct}%"
							aria-hidden="true"
						></span>
					{/if}
					<input
						type="range"
						min="0"
						max={duration > 0 ? duration : 0}
						step="0.1"
						value={Math.min(currentTime, duration || 0)}
						disabled={duration <= 0}
						oninput={seek}
						aria-label="Audio playback position"
						class="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
					/>
				</div>
				<span class="shrink-0 text-[11px] tabular-nums text-stone-400 dark:text-stone-500">
					{duration > 0 ? formatTime(duration) : '--:--'}
				</span>
				{#if variant !== 'row'}
					<button
						type="button"
						class="shrink-0 rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
						aria-label="Playback speed {playbackRate}x"
						onclick={cycleRate}
					>{playbackRate}x</button>
				{/if}
				<button
					type="button"
					class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-200/70 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					aria-label={muted ? 'Unmute audio' : 'Mute audio'}
					onclick={toggleMute}
				>
					{#if muted}
						<VolumeX class="h-3.5 w-3.5" />
					{:else}
						<Volume2 class="h-3.5 w-3.5" />
					{/if}
				</button>
			{/if}
			{#if downloadSrc}
				<a
					href={downloadSrc}
					download
					class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-200/70 hover:text-stone-700 dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-stone-200"
					aria-label="Download audio"
					title="Download audio"
				>
					<Download class="h-3.5 w-3.5" />
				</a>
			{/if}
		</div>
	</div>
{/if}
