import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import type { Note } from '$lib/types';

export const load: PageLoad = async ({ params, fetch }) => {
	const response = await fetch(`/api/notes/${encodeURIComponent(params.id)}`);
	if (!response.ok) throw error(404, 'Note not found');
	const data = await response.json();
	return { note: data.note as Note };
};
