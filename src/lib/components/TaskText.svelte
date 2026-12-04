<script lang="ts">
	import { renderPlainLinks, type LinkRef } from '$lib/note-links';

	// ONE rendering of a task's text: tasks stay plain text (no Markdown), so
	// escape, turn bare URLs into links and `[[uuid]]` into pills, like
	// principles. The row opens the task on click, but an anchor inside the
	// text keeps its own navigation, so links are never nested in a button.
	type Props = {
		content: string;
		links?: LinkRef[];
		/** Omit for text that is not a navigation target (menus, previews). */
		onOpen?: () => void;
		class?: string;
	};
	let { content, links, onOpen, class: extra = '' }: Props = $props();

	const html = $derived(renderPlainLinks(content, links));

	function onClick(e: MouseEvent) {
		if (!onOpen) return;
		if ((e.target as HTMLElement | null)?.closest('a')) return;
		onOpen();
	}

	function onKeydown(e: KeyboardEvent) {
		if (!onOpen) return;
		if (e.key !== 'Enter' && e.key !== ' ') return;
		if ((e.target as HTMLElement | null)?.closest('a')) return;
		e.preventDefault();
		onOpen();
	}
</script>

{#if onOpen}
	<div
		role="link"
		tabindex="0"
		class="note-markdown cursor-pointer whitespace-pre-wrap break-words text-left {extra}"
		onclick={onClick}
		onkeydown={onKeydown}
	>{@html html}</div>
{:else}
	<div class="note-markdown whitespace-pre-wrap break-words text-left {extra}">{@html html}</div>
{/if}
