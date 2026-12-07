<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { normalizeIcon } from '$lib/note-icon';

	// A small, curated emoji selector. No dependency and no free-text input:
	// the note icon is one emoji, so a grouped grid is enough. The parent owns
	// the open/close state and the Escape key.
	type Props = {
		value?: string | null;
		onPick: (icon: string) => void;
		onClose: () => void;
	};
	let { value = '', onPick, onClose }: Props = $props();

	const groups: { label: string; emoji: string[] }[] = [
		{
			label: 'Smileys',
			emoji: ['😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😋', '😛', '🤪', '🤨', '🧐', '🤓', '😎', '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '😣', '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡', '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🤗', '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑', '😬', '🙄', '😯', '😴', '🤤', '😪', '😵', '🤐', '🥴', '🤢', '🤮', '🤧', '😷', '🤒', '🤕']
		},
		{
			label: 'People',
			emoji: ['👍', '👎', '👌', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '✋', '🤚', '🖐️', '🖖', '👋', '🤝', '🙏', '💪', '🦾', '🧠', '👀', '🫶', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❤️‍🔥']
		},
		{
			label: 'Nature',
			emoji: ['🌱', '🌿', '☘️', '🍀', '🌵', '🌴', '🌳', '🌲', '🌷', '🌸', '🌹', '🌺', '🌻', '🌼', '🌞', '🌝', '🌙', '⭐', '🌟', '✨', '⚡', '🔥', '🌈', '☁️', '🌧️', '❄️', '🐝', '🐞', '🦋', '🐢', '🐙', '🐬', '🐳', '🦉', '🐦', '🐈', '🐕']
		},
		{
			label: 'Food',
			emoji: ['🍎', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍒', '🍑', '🥑', '🍅', '🥕', '🌽', '🥦', '🍄', '🥐', '🍞', '🧀', '🥚', '🍳', '🥗', '🍕', '🍔', '🌮', '🍣', '🍜', '🍝', '🍰', '🎂', '🍪', '🍫', '☕', '🍵', '🍺', '🍷']
		},
		{
			label: 'Objects',
			emoji: ['📝', '✏️', '🖊️', '🖋️', '📌', '📍', '📎', '🔖', '📚', '📖', '🗓️', '📅', '⏰', '⌛', '🔔', '🎵', '🎶', '🎧', '📷', '🎨', '🎯', '🏆', '🥇', '🎉', '🎊', '🎁', '💡', '🔑', '🗝️', '💻', '🖥️', '📱', '⌨️', '🖱️', '🗂️', '📁', '📂', '🧭', '🧪', '🔬', '🧬', '🛠️', '🔧', '🔨', '⚙️', '🧲', '🧵', '🪡']
		},
		{
			label: 'Places',
			emoji: ['🚀', '✈️', '🚗', '🚲', '🛵', '🚂', '🚆', '⛵', '🚢', '🗺️', '🏔️', '⛰️', '🏕️', '🏖️', '🏝️', '🏠', '🏡', '🏢', '🏛️', '🗼', '🗽']
		}
	];

	function choose(emoji: string) {
		onPick(normalizeIcon(emoji));
		onClose();
	}
</script>

<div
	class="rounded-2xl border border-stone-200 bg-white p-3 shadow-lg dark:border-stone-700 dark:bg-stone-900"
	role="dialog"
	aria-label="Choose a note icon"
>
	<div class="mb-2 flex items-center justify-between gap-2">
		<p class="text-xs font-medium text-stone-500 dark:text-stone-400">Choose an icon</p>
		<button
			type="button"
			class="grid h-7 w-7 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-stone-200"
			aria-label="Close icon picker"
			onclick={onClose}
		><X class="h-3.5 w-3.5" /></button>
	</div>
	{#if value}
		<button
			type="button"
			class="mb-2 rounded-full border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-stone-500 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800"
			onclick={() => { onPick(''); onClose(); }}
		>Remove icon</button>
	{/if}
	<div class="max-h-64 space-y-2 overflow-y-auto pr-1">
		{#each groups as group (group.label)}
			<section aria-label={group.label}>
				<p class="mb-1 text-[10px] font-medium uppercase tracking-widest text-stone-400 dark:text-stone-500">{group.label}</p>
				<div class="grid grid-cols-8 gap-0.5">
					{#each group.emoji as emoji (emoji)}
						<button
							type="button"
							class="grid h-8 w-8 place-items-center rounded-lg text-lg leading-none hover:bg-stone-100 dark:hover:bg-stone-800 {emoji === value ? 'bg-amber-100 ring-1 ring-amber-400 dark:bg-amber-900/40' : ''}"
							aria-label={emoji}
							aria-pressed={emoji === value}
							onclick={() => choose(emoji)}
						>{emoji}</button>
					{/each}
				</div>
			</section>
		{/each}
	</div>
</div>
