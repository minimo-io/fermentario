import { getTagMetadata } from '$lib/server/db';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const tag = decodeURIComponent(params.tag).trim().toLowerCase().slice(0, 60);
	const metadata = getTagMetadata(tag);
	return {
		tagMetadata: {
			color: metadata?.color ?? 'gray',
			description: metadata?.description ?? ''
		}
	};
};
