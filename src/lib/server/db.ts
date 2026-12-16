import type { Journal } from '$lib/platform/journal';
import { getDb, getJournal, NoActiveJournalError } from './journal-store';

/**
 * The 11 API routes still import named database functions from here. They are
 * lazy delegates now: the journal file is opened on first use, not when this
 * module is imported. The active journal can be missing, broken or replaced
 * without every route discovering that at module-evaluation time.
 */

function bind<K extends keyof Journal>(key: K): Journal[K] {
	return ((...args: unknown[]) => {
		const fn = getJournal()[key] as unknown as (...inner: unknown[]) => unknown;
		return fn(...args);
	}) as Journal[K];
}

export const createNote = bind('createNote');
export const deleteNote = bind('deleteNote');
export const updateNote = bind('updateNote');
export const getNote = bind('getNote');
export const getLatestNote = bind('getLatestNote');
export const listNotesPage = bind('listNotesPage');
export const listNotesLinkingTo = bind('listNotesLinkingTo');
export const countNotesByTag = bind('countNotesByTag');
export const setNoteTags = bind('setNoteTags');
export const removeNoteTag = bind('removeNoteTag');
export const setNoteFeatured = bind('setNoteFeatured');
export const setNoteImportant = bind('setNoteImportant');
export const setNotePublished = bind('setNotePublished');
export const setNoteCommentsEnabled = bind('setNoteCommentsEnabled');
export const setNoteCover = bind('setNoteCover');
export const removeNoteCover = bind('removeNoteCover');
export const getNotePhoto = bind('getNotePhoto');
export const setNoteAudio = bind('setNoteAudio');
export const removeNoteAudio = bind('removeNoteAudio');
export const getNoteAudio = bind('getNoteAudio');
export const setNoteVideo = bind('setNoteVideo');
export const setNoteTitle = bind('setNoteTitle');
export const setNoteKind = bind('setNoteKind');
export const setNoteMonospace = bind('setNoteMonospace');
export const setNoteIcon = bind('setNoteIcon');
export const searchJournal = bind('searchJournal');
export const countNotes = bind('countNotes');
export const getRunningTimeEntry = bind('getRunningTimeEntry');
export const listTimeEntries = bind('listTimeEntries');
export const listTimeEntriesByTag = bind('listTimeEntriesByTag');
export const updateTimeEntry = bind('updateTimeEntry');
export const startTimeEntry = bind('startTimeEntry');
export const stopTimeEntry = bind('stopTimeEntry');
export const deleteTimeEntry = bind('deleteTimeEntry');
export const getTimeTrackerStats = bind('getTimeTrackerStats');
export const getPublicConfig = bind('getPublicConfig');
export const setPublicConfig = bind('setPublicConfig');
export const getAdminConfig = bind('getAdminConfig');
export const setAdminConfig = bind('setAdminConfig');
export const listBooks = bind('listBooks');
export const getBook = bind('getBook');
export const getBookBytes = bind('getBookBytes');
export const addBook = bind('addBook');
export const setBookPosition = bind('setBookPosition');
export const deleteBook = bind('deleteBook');
export const listBookNotes = bind('listBookNotes');
export const createBookNote = bind('createBookNote');
export const updateBookNote = bind('updateBookNote');
export const deleteBookNote = bind('deleteBookNote');
export const getApiCredentialStatus = bind('getApiCredentialStatus');
export const setApiCredential = bind('setApiCredential');
export const deleteApiCredential = bind('deleteApiCredential');
export const getNostrProfile = bind('getNostrProfile');
export const setNostrProfile = bind('setNostrProfile');
export const listNostrEvents = bind('listNostrEvents');
export const addNostrEvent = bind('addNostrEvent');
export const getNostrStats = bind('getNostrStats');
export const getNostrHeatmap = bind('getNostrHeatmap');
export const listTodoGroups = bind('listTodoGroups');
export const createTodoGroup = bind('createTodoGroup');
export const renameTodoGroup = bind('renameTodoGroup');
export const deleteTodoGroup = bind('deleteTodoGroup');
export const setTodoGroupOrder = bind('setTodoGroupOrder');
export const listTodoItems = bind('listTodoItems');
export const listUrgentTodoItems = bind('listUrgentTodoItems');
export const getTodoItem = bind('getTodoItem');
export const createTodoItem = bind('createTodoItem');
export const updateTodoItem = bind('updateTodoItem');
export const deleteTodoItem = bind('deleteTodoItem');
export const setTodoItemTags = bind('setTodoItemTags');
export const setTodoItemPhoto = bind('setTodoItemPhoto');
export const removeTodoItemPhoto = bind('removeTodoItemPhoto');
export const getTodoItemPhoto = bind('getTodoItemPhoto');
export const listTodoItemsByTag = bind('listTodoItemsByTag');
export const setTodoItemOrder = bind('setTodoItemOrder');
export const listInProgressItems = bind('listInProgressItems');
export const listDoneItems = bind('listDoneItems');
export const listTaskComments = bind('listTaskComments');
export const createTaskComment = bind('createTaskComment');
export const updateTaskComment = bind('updateTaskComment');
export const deleteTaskComment = bind('deleteTaskComment');
export const listNoteComments = bind('listNoteComments');
export const listTimelinePage = bind('listTimelinePage');
export const createNoteComment = bind('createNoteComment');
export const updateNoteComment = bind('updateNoteComment');
export const deleteNoteComment = bind('deleteNoteComment');
export const listPrinciples = bind('listPrinciples');
export const getPrinciple = bind('getPrinciple');
export const createPrinciple = bind('createPrinciple');
export const updatePrinciple = bind('updatePrinciple');
export const deletePrinciple = bind('deletePrinciple');
export const setPrincipleOrder = bind('setPrincipleOrder');
export const setPrincipleVideo = bind('setPrincipleVideo');
export const listPrinciplesByTag = bind('listPrinciplesByTag');
export const setPrincipleTags = bind('setPrincipleTags');
export const listPrincipleComments = bind('listPrincipleComments');
export const createPrincipleComment = bind('createPrincipleComment');
export const updatePrincipleComment = bind('updatePrincipleComment');
export const deletePrincipleComment = bind('deletePrincipleComment');
export const listHoldings = bind('listHoldings');
export const createHolding = bind('createHolding');
export const updateHolding = bind('updateHolding');
export const deleteHolding = bind('deleteHolding');
export const listHoldingActions = bind('listHoldingActions');
export const listTradeHistory = bind('listTradeHistory');
export const recordHoldingAction = bind('recordHoldingAction');
export const getHoldingsSummary = bind('getHoldingsSummary');
export const getCategoryGoals = bind('getCategoryGoals');
export const setHoldingsGoals = bind('setHoldingsGoals');
export const listHoldingValueHistory = bind('listHoldingValueHistory');
export const listPortfolioValueHistory = bind('listPortfolioValueHistory');
export const refreshRates = bind('refreshRates');
export const listTagColors = bind('listTagColors');
export const getTagMetadata = bind('getTagMetadata');
export const setTagMetadata = bind('setTagMetadata');
export const listTagCounts = bind('listTagCounts');
export const listPublicTagCounts = bind('listPublicTagCounts');
export const countPublishedNotesByTag = bind('countPublishedNotesByTag');
export const setTagColor = bind('setTagColor');
export const listStockItems = bind('listStockItems');
export const getStockItem = bind('getStockItem');
export const createStockItem = bind('createStockItem');
export const updateStockItem = bind('updateStockItem');
export const deleteStockItem = bind('deleteStockItem');
export const setStockItemPhoto = bind('setStockItemPhoto');
export const getStockItemPhoto = bind('getStockItemPhoto');
export const addStockPhotos = bind('addStockPhotos');
export const removeStockPhotos = bind('removeStockPhotos');
export const getStockPhoto = bind('getStockPhoto');
export const listStockActions = bind('listStockActions');
export const recordStockConsume = bind('recordStockConsume');
export const getStockGoals = bind('getStockGoals');
export const setStockGoals = bind('setStockGoals');
export const listStockCategoryGoals = bind('listStockCategoryGoals');
export const setStockCategoryGoals = bind('setStockCategoryGoals');
export const listStockRegistries = bind('listStockRegistries');
export const setStockCategory = bind('setStockCategory');
export const deleteStockGroup = bind('deleteStockGroup');
export const listShoppingExtras = bind('listShoppingExtras');
export const addShoppingExtra = bind('addShoppingExtra');
export const removeShoppingExtra = bind('removeShoppingExtra');
export const listQuoteFetchLog = bind('listQuoteFetchLog');
export const listTradingOrgs = bind('listTradingOrgs');
export const updateTradingOrg = bind('updateTradingOrg');
export const listTradingOrders = bind('listTradingOrders');
export const createTradingOrder = bind('createTradingOrder');
export const deleteTradingOrder = bind('deleteTradingOrder');
export const updateTradingOrder = bind('updateTradingOrder');
export const setTradingTarget = bind('setTradingTarget');
export const refreshTradingQuotes = bind('refreshTradingQuotes');
export const getTradingSummary = bind('getTradingSummary');
export const getTradingStrip = bind('getTradingStrip');
export const getTradingQuoteHistory = bind('getTradingQuoteHistory');
export const getRipioQuote = bind('getRipioQuote');
export const getGlobalBtcQuote = bind('getGlobalBtcQuote');
export const refreshMarket = bind('refreshMarket');
export const refreshTickerQuote = bind('refreshTickerQuote');
export const listB3Tickers = bind('listB3Tickers');
export const addB3Ticker = bind('addB3Ticker');

export { getDb, getJournal, NoActiveJournalError };

export type {
	Note,
	NoteRow,
	NoteCursor,
	NotePage,
	TodoGroup,
	TodoItem,
	TodoProgressItem,
	TaskComment,
	NoteComment,
	Principle,
	HoldingAction,
	HoldingActionKind,
	HoldingValuePoint,
	PortfolioValuePoint,
	QuoteFetchEntry,
	TradingOrg,
	TradingOrder,
	TradingDiaryLine,
	TradingPosition,
	TradingMonthRow,
	TradingSummary,
	TradingStripItem,
	TradingQuotePoint,
	StockItem,
	StockKind,
	StockItemInput,
	StockItemPhoto,
	StockAction,
	StockCategoryGoal,
	StockCategoryGoalInput,
	StockCategoryInput
} from '$lib/platform/journal';
