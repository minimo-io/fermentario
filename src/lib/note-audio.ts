/** Maximum stored audio file size per note (10 MB). */
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export const AUDIO_ACCEPT = 'audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.webm,.flac';

const MIME_ALIASES: Record<string, string> = {
	'audio/mp3': 'audio/mpeg',
	'audio/mpeg': 'audio/mpeg',
	'audio/mp4': 'audio/mp4',
	'audio/m4a': 'audio/mp4',
	'audio/x-m4a': 'audio/mp4',
	'video/mp4': 'audio/mp4',
	'audio/aac': 'audio/aac',
	'audio/x-aac': 'audio/aac',
	'audio/ogg': 'audio/ogg',
	'audio/opus': 'audio/ogg',
	'audio/wav': 'audio/wav',
	'audio/wave': 'audio/wav',
	'audio/x-wav': 'audio/wav',
	'audio/vnd.wave': 'audio/wav',
	'audio/webm': 'audio/webm',
	'video/webm': 'audio/webm',
	'audio/flac': 'audio/flac',
	'audio/x-flac': 'audio/flac'
};

/** Normalize a browser-supplied MIME string (dropping codec parameters). */
export function normalizeAudioMime(raw: string | undefined | null): string | null {
	if (!raw) return null;
	const base = raw.split(';', 1)[0]?.trim().toLowerCase() ?? '';
	return MIME_ALIASES[base] ?? null;
}

/** Sniff the container/frame header so non-audio files and empty browser MIMEs
 *  are handled reliably. */
export function sniffAudioMime(bytes: Uint8Array): string | null {
	if (bytes.length < 4) return null;
	// ID3v2 tag or MPEG ADTS/MP3 frame sync
	if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return 'audio/mpeg';
	if (bytes[0] === 0xff && (bytes[1]! & 0xf6) === 0xf0) return 'audio/aac';
	if (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0) return 'audio/mpeg';
	// Ogg container (Vorbis / Opus)
	if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'audio/ogg';
	// FLAC
	if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) return 'audio/flac';
	// WebM / Matroska EBML header
	if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'audio/webm';
	// RIFF....WAVE
	if (
		bytes.length >= 12 &&
		bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
		bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45
	) {
		return 'audio/wav';
	}
	// ISO Base Media / MP4 / M4A (`ftyp` box at offset 4)
	if (
		bytes.length >= 8 &&
		bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70
	) {
		return 'audio/mp4';
	}
	return null;
}

/** Validate an uploaded audio buffer and return its canonical MIME + clean filename. */
export function validateAudioUpload(
	bytes: Uint8Array,
	mimeHint?: string | null,
	filename?: string | null
): { ok: true; mime: string; filename: string } | { ok: false; error: string } {
	if (bytes.length === 0) return { ok: false, error: 'Audio file is empty.' };
	if (bytes.length > MAX_AUDIO_BYTES) {
		return { ok: false, error: 'Audio file is larger than 10 MB.' };
	}
	const sniffed = sniffAudioMime(bytes);
	const hinted = normalizeAudioMime(mimeHint);
	const mime = sniffed ?? (hinted && bytes.length >= 12 ? hinted : null);
	if (!mime || !sniffed) {
		return { ok: false, error: 'Unsupported audio file. Use MP3, M4A, AAC, OGG, WAV, WebM, or FLAC.' };
	}
	const cleanName = String(filename ?? '')
		.replace(/[\r\n\0/\\]+/g, ' ')
		.trim()
		.slice(0, 120);
	return { ok: true, mime, filename: cleanName };
}

/** Quick client-side pre-check before uploading. */
export function validateClientAudioFile(file: File): string | null {
	if (file.size <= 0) return 'Audio file is empty.';
	if (file.size > MAX_AUDIO_BYTES) return 'Audio file is larger than 10 MB.';
	const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
	const okExt = ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'webm', 'flac', 'mp4'].includes(ext);
	if (file.type && !normalizeAudioMime(file.type) && !okExt) {
		return 'Unsupported audio format. Use MP3, M4A, AAC, OGG, WAV, WebM, or FLAC.';
	}
	return null;
}

/** Human-readable byte size for editor badges. */
export function formatAudioSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
	if (bytes < 1024) return `${bytes} B`;
	const kb = bytes / 1024;
	if (kb < 1024) return `${Math.round(kb)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
