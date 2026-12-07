/** One optional emoji icon per note. The picker writes a single emoji; this
 *  guard keeps the stored value short and rejects anything that is not made of
 *  emoji code points, so a caller cannot turn the icon slot into free text. */
export const NOTE_ICON_MAX = 16;

const ICON_RE =
	/^[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f\u20e3\u0023\u002a\u0030-\u0039]+$/u;

export function normalizeIcon(value: unknown): string {
	if (typeof value !== 'string') return '';
	const clean = value.trim();
	if (!clean || !ICON_RE.test(clean)) return '';
	return Array.from(clean).slice(0, NOTE_ICON_MAX).join('');
}
