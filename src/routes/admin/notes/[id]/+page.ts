import { browser } from '$app/environment';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import type { Note, NoteComment } from '$lib/types';
import { offlineNotes } from '$lib/offline-notes.svelte';

export const load: PageLoad = async ({ params, fetch, parent }) => {
	const parentData = await parent();
	const journalId = parentData.journalId ?? offlineNotes.activeJournalId;
	let res: Response;
	try {
		res = await fetch(`/api/notes/${encodeURIComponent(params.id)}`);
	} catch {
		if (browser) {
			const saved = await offlineNotes.getNote(params.id, journalId);
			if (saved) {
				return {
					note: saved.note,
					comments: saved.comments,
					offlineCopy: true,
					offlineSavedAt: saved.savedAt
				};
			}
			throw error(503, 'No offline copy of this note is saved on this device.');
		}
		throw error(503, 'Note data is not available.');
	}
	if (!res.ok) {
		if (res.status >= 500 && browser) {
			const saved = await offlineNotes.getNote(params.id, journalId);
			if (saved) {
				return {
					note: saved.note,
					comments: saved.comments,
					offlineCopy: true,
					offlineSavedAt: saved.savedAt
				};
			}
		}
		throw error(res.status === 404 ? 404 : 503, res.status === 404 ? 'Note not found' : 'Note data is not available.');
	}
	const d = await res.json();
	const note = d.note as Note;
	let comments: NoteComment[] = [];
	let commentsOffline = false;
	let offlineSavedAt: number | null = null;
	try {
		const cres = await fetch(`/api/notes/${encodeURIComponent(params.id)}/comments`);
		if (cres.ok) {
			comments = (((await cres.json()).comments as NoteComment[]) ?? []);
		} else if (browser) {
			const saved = await offlineNotes.getNote(params.id, journalId);
			if (saved) {
				comments = saved.comments;
				commentsOffline = true;
				offlineSavedAt = saved.savedAt;
			}
		}
	} catch {
		if (browser) {
			const saved = await offlineNotes.getNote(params.id, journalId);
			comments = saved?.comments ?? [];
			commentsOffline = !!saved;
			offlineSavedAt = saved?.savedAt ?? null;
		}
	}
	if (browser) {
		await offlineNotes.saveCopy(note, commentsOffline ? undefined : comments, journalId);
	}
	return {
		note,
		comments,
		offlineCopy: commentsOffline,
		offlineSavedAt
	};
};
