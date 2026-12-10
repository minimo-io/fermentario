/**
 * Every keyboard shortcut in the app lives here. The help dialog renders this
 * list, so add or change a shortcut here in the same change that wires it.
 *
 * `Mod` renders as ⌘ on Apple and Ctrl elsewhere.
 */

export type Shortcut = {
	keys: string[];
	label: string;
	/** Where the shortcut applies; omitted means everywhere. */
	where?: string;
};

export type ShortcutGroup = { group: string; items: Shortcut[] };

/** Letter keys used on the admin note view page. */
export const NOTE_PAGE_KEYS = {
	back: 'b'
} as const;

/** Letter keys used only inside an open action sheet. */
export const ACTION_MENU_KEYS = {
	note: { open: 'o', readAloud: 'r', edit: 'e', comments: 'c', feature: 'f', publish: 'p' },
	todoItem: { open: 'o', urgent: 'u', done: 'd', progress: 'i', edit: 'e' },
	todoProgressItem: { open: 'o', urgent: 'u', done: 'd', progress: 'i' },
	todoGroup: { rename: 'r' },
	principle: { open: 'o', edit: 'e' },
	bookHighlight: { edit: 'e' }
} as const;

export type ActionMenuBinding = { key: string; run: () => void };

/** Run a letter shortcut only inside its action sheet. Ignore modifiers,
 *  repeats and editable targets so shortcuts do not steal text input. */
export function runActionMenuShortcut(event: KeyboardEvent, bindings: ActionMenuBinding[]): boolean {
	if (
		event.isComposing ||
		event.repeat ||
		event.metaKey ||
		event.ctrlKey ||
		event.altKey ||
		event.shiftKey
	) return false;
	const target = event.target;
	if (
		typeof HTMLElement !== 'undefined' &&
		target instanceof HTMLElement &&
		(target.isContentEditable || !!target.closest('input, textarea, select'))
	) return false;
	const binding = bindings.find((item) => item.key.toLowerCase() === event.key.toLowerCase());
	if (!binding) return false;
	event.preventDefault();
	event.stopPropagation();
	binding.run();
	return true;
}

export const SHORTCUTS: ShortcutGroup[] = [
	{
		group: 'Everywhere',
		items: [
			{ keys: ['Mod', 'K'], label: 'Open search' },
			{ keys: [':'], label: 'Open commands' }
		]
	},
	{
		group: 'Admin',
		items: [
			{ keys: ['1', '–', '5'], label: 'Switch section, one digit per section', where: 'Admin' },
			{ keys: ['Mod', 'Shift', 'L'], label: 'Open the note editor' },
			{ keys: [NOTE_PAGE_KEYS.back.toUpperCase()], label: 'Back to all notes', where: 'Note view (not editing)' },
			{ keys: ['E'], label: 'Edit the note', where: 'Note page' },
			{ keys: ['F'], label: 'Toggle note fullscreen', where: 'Note page' },
			{ keys: ['Mod', 'Shift', 'A'], label: 'Add an item', where: 'To-do, Principles, Stocks' },
			{ keys: ['Mod', 'Enter'], label: 'Save the note, comment or item you are editing', where: 'Editors' }
		]
	},
	{
		group: 'Action menus',
		items: [
			{ keys: [ACTION_MENU_KEYS.note.edit.toUpperCase()], label: 'Edit this note', where: 'Note actions' },
			{ keys: [ACTION_MENU_KEYS.note.open.toUpperCase()], label: 'Open this note', where: 'Note actions, when available' },
			{ keys: [ACTION_MENU_KEYS.note.readAloud.toUpperCase()], label: 'Read this note aloud', where: 'Note actions' },
			{ keys: [ACTION_MENU_KEYS.note.comments.toUpperCase()], label: 'Toggle comments', where: 'Note actions' },
			{ keys: [ACTION_MENU_KEYS.note.feature.toUpperCase()], label: 'Feature or unfeature this note', where: 'Note actions' },
			{ keys: [ACTION_MENU_KEYS.note.publish.toUpperCase()], label: 'Publish or unpublish this note', where: 'Note actions' },
			{ keys: [ACTION_MENU_KEYS.todoItem.edit.toUpperCase()], label: 'Edit this item', where: 'To-do item actions' },
			{ keys: [ACTION_MENU_KEYS.todoItem.open.toUpperCase()], label: 'Open details', where: 'To-do item actions' },
			{ keys: [ACTION_MENU_KEYS.todoItem.done.toUpperCase()], label: 'Toggle done', where: 'To-do item and progress actions' },
			{ keys: [ACTION_MENU_KEYS.todoItem.progress.toUpperCase()], label: 'Toggle in progress', where: 'To-do item and progress actions' },
			{ keys: [ACTION_MENU_KEYS.todoItem.urgent.toUpperCase()], label: 'Toggle urgency', where: 'To-do item and progress actions' },
			{ keys: [ACTION_MENU_KEYS.todoGroup.rename.toUpperCase()], label: 'Rename this group', where: 'To-do group actions' },
			{ keys: [ACTION_MENU_KEYS.principle.edit.toUpperCase()], label: 'Edit this principle', where: 'Principle actions' },
			{ keys: [ACTION_MENU_KEYS.principle.open.toUpperCase()], label: 'Open this principle', where: 'Principle actions' },
			{ keys: [ACTION_MENU_KEYS.bookHighlight.edit.toUpperCase()], label: 'Add or edit highlight note', where: 'Book highlight actions' }
		]
	},
	{
		group: 'Time tracker',
		items: [
			{ keys: ['Enter'], label: 'Start the timer', where: 'Start row' }
		]
	}
];

/** Shortcut tokens for a `Kbd` chip on the current platform. */
export function shortcutKeys(keys: string[], apple: boolean): string[] {
	return keys.map((k) => (k === 'Mod' ? (apple ? '⌘' : 'Ctrl') : k));
}
