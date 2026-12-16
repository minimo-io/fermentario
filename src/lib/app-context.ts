import type { Note, NoteKind } from './types';
import type { TimelineComment } from './note-pager.svelte';

/** Shared key for the admin shell context. Routes are thin: the `admin`
 *  layout owns journal state and hands slices to each section page,
 *  which forwards them to the tab components as plain props. */
export const APP_KEY = Symbol('fermentario.app');

export interface NotesContext {
	comments: TimelineComment[];
	onCommentAdded: (note: Note, comment: TimelineComment) => void;
	onCommentEdited: (comment: TimelineComment) => void;
	onCommentDeleted: (noteId: string, commentId: string) => void;
	refreshTimeline: () => Promise<void>;
	featured: Note[];
	featuredOffline: boolean;
	notes: Note[];
	hasMore: boolean;
	loadingMore: boolean;
	onLoadMore: () => void;
	onDeleteNote: (id: string) => void;
	onEditNote: (id: string, content: string, video?: string, createdAt?: number, title?: string, icon?: string, kind?: NoteKind) => Promise<Note>;
	onToggleMonospace: (note: Note) => Promise<void>;
	onFeatureNote: (note: Note) => void;
	onImportantNote: (note: Note) => Promise<Note>;
	onPublishNote: (note: Note) => void;
	onToggleComments: (note: Note) => Promise<void>;
	onCoverNote: (note: Note, coverId: string | null) => void;
	onAudioNote: (note: Note, audioId: string | null) => void;
	onRemoveTag: (noteId: string, tag: string) => void;
}

export interface DisplayContext {
	lang: string;
	widthClass: string;
}

/** Per-ticker quote refresh, owned by the admin layout and shared with the
 *  Trading page, which is a child route rather than a layout prop. */
export interface MarketContext {
	onRefreshTicker: (ticker: string) => void;
	refreshingTicker: string | null;
}

export interface AppContext {
	notes: NotesContext;
	display: DisplayContext;
	market: MarketContext;
	onError: (message: string) => void;
}
