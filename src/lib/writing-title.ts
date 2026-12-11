export const NOTE_TITLE_MAX_LENGTH = 60;
const LEGACY_NOTE_TITLE_MAX_LENGTH = 120;

function titleFromText(text: string, maxLength: number): string {
	const paragraph = text.trim().split(/\r?\n\s*\r?\n/, 1)[0]?.replace(/\s+/g, ' ').trim() ?? '';
	if (paragraph.length <= maxLength) return paragraph;
	return `${paragraph.slice(0, maxLength - 1).trimEnd()}…`;
}

/** Use a concise first-paragraph title for a writing idea. */
export function writingTitleFromText(text: string): string {
	return titleFromText(text, NOTE_TITLE_MAX_LENGTH);
}

export function isGeneratedWritingTitle(title: string | undefined, text: string): boolean {
	return Boolean(
		title &&
			(title === writingTitleFromText(text) || title === titleFromText(text, LEGACY_NOTE_TITLE_MAX_LENGTH))
	);
}
