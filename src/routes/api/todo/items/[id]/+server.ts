import { json } from '@sveltejs/kit';
import { getTodoItem, updateTodoItem, deleteTodoItem, setTodoItemTags } from '$lib/server/db';
import { splitHashtags } from '$lib/hashtags';
import { splitLeadingSubgroup } from '$lib/subgroups';
import { extractYouTubeId } from '$lib/youtube';

export async function GET({ params }) {
	const item = getTodoItem(params.id);
	if (!item) return json({ error: 'item not found' }, { status: 404 });
	return json({ item });
}

export async function PATCH({ params, request }) {
	const body = await request.json();
	if (!getTodoItem(params.id)) return json({ error: 'item not found' }, { status: 404 });
	const patch: { content?: string; done?: boolean; urgent?: boolean; inProgress?: boolean; subgroup?: string; video?: string; group_id?: string } = {};
	// Editing text re-parses hashtags anywhere, exactly like notes, and a
	// leading (subgroup) moves the item (empty prefix clears it).
	if (typeof body?.content === 'string') {
		const { content, tags } = splitHashtags(body.content);
		const group = splitLeadingSubgroup(content);
		if (!group.content.trim()) return json({ error: 'empty item' }, { status: 400 });
		patch.content = group.content;
		patch.subgroup = group.subgroup;
		setTodoItemTags(params.id, tags);
	}
	if (typeof body?.video === 'string') {
		const raw = body.video.trim();
		if (raw) {
			const id = extractYouTubeId(raw);
			if (!id) return json({ error: 'not a YouTube URL' }, { status: 400 });
			patch.video = id;
		} else {
			patch.video = '';
		}
	}
	if (typeof body?.done === 'boolean') patch.done = body.done;
	if (typeof body?.urgent === 'boolean') patch.urgent = body.urgent;
	if (typeof body?.inProgress === 'boolean') patch.inProgress = body.inProgress;
	if (typeof body?.group_id === 'string' && body.group_id) patch.group_id = body.group_id;
	const item = updateTodoItem(params.id, patch);
	if (!item) return json({ error: 'item not found or bad group' }, { status: 404 });
	return json({ item });
}

export async function DELETE({ params }) {
	if (!getTodoItem(params.id)) return json({ error: 'item not found' }, { status: 404 });
	deleteTodoItem(params.id);
	return json({ ok: true });
}
