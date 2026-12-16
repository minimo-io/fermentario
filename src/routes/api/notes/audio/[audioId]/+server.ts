import { getNoteAudio } from '$lib/server/db';

/** Serve a note's audio recording with byte-range support so browsers can seek. */
export async function GET({ params, request }) {
	const item = getNoteAudio(params.audioId);
	if (!item) {
		return new Response('no audio', {
			status: 404,
			headers: { 'cache-control': 'no-store' }
		});
	}

	const total = item.audio.length;
	const etag = `"${params.audioId}-${item.createdAt}"`;
	const baseHeaders = {
		'content-type': item.mime,
		'accept-ranges': 'bytes',
		'cache-control': 'public, max-age=31536000, immutable',
		etag
	};

	const rangeHeader = request.headers.get('range');
	if (rangeHeader) {
		const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
		if (!m || (!m[1] && !m[2])) {
			return new Response(null, {
				status: 416,
				headers: { ...baseHeaders, 'content-range': `bytes */${total}` }
			});
		}
		let start: number;
		let end: number;
		if (!m[1]) {
			const suffix = Number(m[2]);
			if (!Number.isFinite(suffix) || suffix <= 0) {
				return new Response(null, {
					status: 416,
					headers: { ...baseHeaders, 'content-range': `bytes */${total}` }
				});
			}
			start = Math.max(0, total - suffix);
			end = total - 1;
		} else {
			start = Number(m[1]);
			end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
		}
		if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
			return new Response(null, {
				status: 416,
				headers: { ...baseHeaders, 'content-range': `bytes */${total}` }
			});
		}
		const slice = item.audio.subarray(start, end + 1);
		return new Response(slice as unknown as BodyInit, {
			status: 206,
			headers: {
				...baseHeaders,
				'content-length': String(slice.length),
				'content-range': `bytes ${start}-${end}/${total}`
			}
		});
	}

	return new Response(item.audio as unknown as BodyInit, {
		status: 200,
		headers: {
			...baseHeaders,
			'content-length': String(total)
		}
	});
}
