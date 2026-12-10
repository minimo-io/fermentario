import { json } from '@sveltejs/kit';
import { matchAgentApiRead } from '$lib/agent-api.mjs';
import { agentApiOrigin, useAgentApiCapability } from '$lib/server/agent-api-capability';

const MAX_BODY_BYTES = 8_000;
const MAX_RESPONSE_BYTES = 2_000_000;

async function readBody(request: Request): Promise<{ body: unknown } | { tooLarge: true } | null> {
	if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return { tooLarge: true };
	const reader = request.body?.getReader();
	if (!reader) return null;
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_BODY_BYTES) {
			await reader.cancel();
			return { tooLarge: true };
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	try {
		return { body: JSON.parse(new TextDecoder().decode(bytes)) };
	} catch {
		return null;
	}
}

export async function POST({ request, locals, url }) {
	const authorization = request.headers.get('authorization') ?? '';
	const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
	const origin = agentApiOrigin(url);
	if (!token || !useAgentApiCapability(token, locals.journalId, origin)) {
		return json({ error: 'This Fermentario API access has expired.' }, { status: 401 });
	}

	if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
		return json({ error: 'The API request must use JSON.' }, { status: 415 });
	}
	const parsed = await readBody(request);
	if (parsed && 'tooLarge' in parsed) return json({ error: 'The API request is too large.' }, { status: 413 });
	const body = parsed?.body as { path?: unknown; query?: unknown } | null;
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		return json({ error: 'The API request must be a JSON object.' }, { status: 400 });
	}
	const route = matchAgentApiRead(body.path, body.query);
	if (!route) {
		return json(
			{ error: 'That route or query is not available to the read-only Fermentario API tool.' },
			{ status: 403 }
		);
	}

	const target = new URL(body.path as string, origin);
	for (const [key, value] of Object.entries(body.query as Record<string, string>)) {
		target.searchParams.set(key, value);
	}

	try {
		const response = await fetch(target, {
			method: 'GET',
			headers: { accept: 'application/json', 'cache-control': 'no-cache' },
			redirect: 'error',
			signal: AbortSignal.timeout(15_000)
		});
		const contentType = response.headers.get('content-type') ?? '';
		if (!contentType.includes('application/json')) {
			return json({ error: 'The selected Fermentario API route did not return JSON.' }, { status: 502 });
		}
		const reader = response.body?.getReader();
		if (!reader) return json({ status: response.status, data: null });
		const chunks: Uint8Array[] = [];
		let size = 0;
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > MAX_RESPONSE_BYTES) {
				await reader.cancel();
				return json(
					{ error: 'This API result is too large. Request a smaller page or use a narrower filter.' },
					{ status: 413 }
				);
			}
			chunks.push(value);
		}
		const bytes = new Uint8Array(size);
		let offset = 0;
		for (const chunk of chunks) {
			bytes.set(chunk, offset);
			offset += chunk.byteLength;
		}
		const data = JSON.parse(new TextDecoder().decode(bytes));
		return json({ status: response.status, data }, { headers: { 'cache-control': 'no-store' } });
	} catch (cause) {
		const message = cause instanceof Error && cause.name === 'TimeoutError'
			? 'The Fermentario API request timed out.'
			: 'The Fermentario API request failed.';
		return json({ error: message }, { status: 502 });
	}
}
