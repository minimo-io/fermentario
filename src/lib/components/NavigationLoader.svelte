<script lang="ts">
	import { onMount } from 'svelte';
	import { navigating, page } from '$app/state';
	import { loading } from '$lib/loading.svelte';

	let visible = $state(false);
	// The static bar in app.html covers the pre-hydration window. This
	// component removes it on mount and takes over. The first tracked wait
	// shows at once; later waits keep the anti-flash delay.
	let busySeen = false;
	let primed = false;

	onMount(() => {
		document.getElementById('boot-loader')?.remove();
	});

	// The bare reader owns the viewport and its own loading state. Background
	// failures there surface only in the offline banner, never as a bar over
	// the book.
	const readerPage = $derived(page.url.pathname.startsWith('/admin/book/'));

	$effect(() => {
		if (readerPage) {
			visible = false;
			return;
		}
		if (!navigating.to && loading.pending === 0) {
			visible = false;
			if (busySeen) primed = true;
			return;
		}
		busySeen = true;
		if (primed) {
			const timer = setTimeout(() => (visible = true), 120);
			return () => clearTimeout(timer);
		}
		visible = true;
	});
</script>

{#if visible}
	<div
		class="nav-loader pointer-events-none fixed inset-x-0 z-[70] h-0.5 overflow-hidden"
		style="top: env(safe-area-inset-top)"
		role="status"
		aria-live="polite"
	>
		<span class="sr-only">Loading…</span>
	</div>
{/if}

<style>
	.nav-loader::after {
		content: '';
		position: absolute;
		inset: 0;
		width: 40%;
		background: linear-gradient(90deg, transparent, #f59e0b, transparent);
		animation: nav-loading 1.1s ease-in-out infinite;
	}
	@keyframes nav-loading {
		from {
			transform: translateX(-120%);
		}
		to {
			transform: translateX(320%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.nav-loader::after {
			animation: none;
			width: 100%;
			opacity: 0.5;
		}
	}
</style>
