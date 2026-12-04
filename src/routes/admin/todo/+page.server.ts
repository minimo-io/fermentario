import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import type { TodoGroup } from '$lib/types';

/** `/admin/todo` has no list of its own: it opens the last one visited, the
 *  first group, or In progress. The choice lives in a cookie so the server can
 *  redirect before the page renders. */
export const load: PageServerLoad = async ({ fetch, cookies }) => {
	const last = cookies.get('todo-list');
	const res = await fetch('/api/todo/groups');
	const groups = res.ok ? (((await res.json()).groups ?? []) as TodoGroup[]) : [];

	if (last === 'progress') throw redirect(307, '/admin/todo/progress');
	const match = groups.find((g) => g.slug === last);
	if (match) throw redirect(307, `/admin/todo/${match.slug}`);
	if (groups[0]?.slug) throw redirect(307, `/admin/todo/${groups[0].slug}`);
	throw redirect(307, '/admin/todo/progress');
};
