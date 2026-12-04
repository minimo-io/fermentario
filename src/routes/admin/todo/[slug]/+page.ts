import { error, redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import type { TodoGroup } from '$lib/types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const load: PageLoad = async ({ params, fetch }) => {
	const res = await fetch('/api/todo/groups');
	const groups = res.ok ? (((await res.json()).groups ?? []) as TodoGroup[]) : [];
	const group = groups.find((g) => g.slug === params.slug);
	if (group) return { group };
	// Before lists had slugs, the last segment was a task id. Keep old links.
	if (UUID.test(params.slug)) throw redirect(307, `/admin/todo/task/${params.slug}`);
	throw error(404, 'List not found');
};
