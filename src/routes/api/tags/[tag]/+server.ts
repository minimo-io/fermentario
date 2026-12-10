import { json } from '@sveltejs/kit';
import { getTagMetadata, setTagMetadata } from '$lib/server/db';
import { isTagColorKey } from '$lib/tag-palette';

const MAX_DESCRIPTION_LENGTH = 500;

function normalizedTag(value: string): string {
	return value.trim().toLowerCase();
}

export async function GET({ params }) {
	const tag = normalizedTag(params.tag ?? '');
	if (!tag || tag.length > 60) return json({ error: 'invalid tag' }, { status: 400 });
	const metadata = getTagMetadata(tag);
	if (!metadata) return json({ error: 'invalid tag' }, { status: 400 });
	return json(metadata);
}

export async function PUT({ params, request }) {
	const tag = normalizedTag(params.tag ?? '');
	if (!tag || tag.length > 60) return json({ error: 'invalid tag' }, { status: 400 });

	const payload: unknown = await request.json().catch(() => null);
	if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
		return json({ error: 'expected a JSON object' }, { status: 400 });
	}
	const body = payload as Record<string, unknown>;
	const hasColor = Object.hasOwn(body, 'color');
	const hasDescription = Object.hasOwn(body, 'description');
	if (!hasColor && !hasDescription) {
		return json({ error: 'provide color or description' }, { status: 400 });
	}

	const updates: { color?: string; description?: string } = {};
	if (hasColor) {
		if (!isTagColorKey(body['color'])) return json({ error: 'unknown color' }, { status: 400 });
		updates.color = body['color'];
	}
	if (hasDescription) {
		if (typeof body['description'] !== 'string') {
			return json({ error: 'description must be text' }, { status: 400 });
		}
		const description = body['description'].trim();
		if (description.length > MAX_DESCRIPTION_LENGTH) {
			return json(
				{ error: `description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer` },
				{ status: 400 }
			);
		}
		updates.description = description;
	}

	const metadata = setTagMetadata(tag, updates);
	if (!metadata) return json({ error: 'invalid tag' }, { status: 400 });
	return json(metadata);
}
