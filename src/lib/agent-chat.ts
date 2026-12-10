export type AgentTurn = { role: 'user' | 'assistant'; content: string };

function text(value: unknown, max: number): string {
	return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Keep a short seed transcript when a CLI session is not available. */
export function compactAgentHistory(input: unknown): AgentTurn[] {
	if (!Array.isArray(input)) return [];
	const turns = input
		.filter((turn): turn is Record<string, unknown> => !!turn && typeof turn === 'object')
		.map((turn) => ({
			role: turn.role === 'assistant' ? 'assistant' as const : 'user' as const,
			content: text(turn.content, 1_200)
		}))
		.filter((turn) => turn.content)
		.slice(-8);
	let total = turns.reduce((sum, turn) => sum + turn.content.length, 0);
	while (turns.length > 0 && total > 8_000) {
		total -= turns.shift()!.content.length;
	}
	return turns;
}

export type AgentCliEvent = {
	sessionId?: string;
	progress?: string;
	text?: string;
	error?: string;
};

export type AgentCliEventParser = (line: string) => AgentCliEvent;

/** Older OpenCode sessions can retain the removed Fermentario agent ID. */
export function isLegacyOpenCodeAgentError(message: string): boolean {
	return /agent\s+not\s+found\s*:?\s*["'`]?fermentario\b/i.test(message) ||
		/agent\s+["'`]?fermentario["'`]?\s+not\s+found\b/i.test(message);
}

function stringAt(value: unknown): string | undefined {
	return typeof value === 'string' && value.length <= 200 ? value : undefined;
}

function nestedText(value: unknown): string {
	if (typeof value === 'string') return value;
	if (!Array.isArray(value)) return '';
	return value
		.filter((part) => !!part && typeof part === 'object')
		.map((part) => {
			const row = part as Record<string, unknown>;
			return typeof row.text === 'string' ? row.text : '';
		})
		.join('');
}

function eventProgress(type: string): string | undefined {
	if (type.includes('compact')) return 'Compacting the saved conversation…';
	if (type.includes('step_start') || type.includes('turn.started')) return 'The agent is working…';
	if (type.includes('step_finish')) return 'Preparing the answer…';
	if (type.includes('tool_use') || type.includes('item.started')) return 'The agent is using a tool…';
	return undefined;
}

function decodeEvent(line: string): Record<string, unknown> | null {
	try {
		const parsed: unknown = JSON.parse(line);
		return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
	} catch {
		return null;
	}
}

export function parseOpenCodeEvent(line: string): AgentCliEvent {
	const event = decodeEvent(line);
	if (!event) return {};
	const part = event.part && typeof event.part === 'object'
		? event.part as Record<string, unknown>
		: {};
	const properties = event.properties && typeof event.properties === 'object'
		? event.properties as Record<string, unknown>
		: {};
	const info = properties.info && typeof properties.info === 'object'
		? properties.info as Record<string, unknown>
		: {};
	const type = typeof event.type === 'string' ? event.type : '';
	const partType = typeof part.type === 'string' ? part.type : '';
	const field = typeof properties.field === 'string' ? properties.field : '';
	const publicTextEvent = type === 'text' || type === 'text.delta' || type === 'message.delta';
	const failure = event.error && typeof event.error === 'object'
		? event.error as Record<string, unknown>
		: {};
	const failureMessage = typeof failure.message === 'string' ? failure.message : undefined;
	return {
		sessionId: stringAt(event.sessionID) ?? stringAt(event.sessionId) ??
			stringAt(part.sessionID) ?? stringAt(properties.sessionID) ?? stringAt(info.id),
		progress: eventProgress(type),
		text: publicTextEvent && partType !== 'reasoning' && field !== 'reasoning' && typeof part.text === 'string'
			? part.text
			: (type === 'text.delta' || type === 'message.delta') && field !== 'reasoning' && typeof event.delta === 'string'
				? event.delta
				: undefined,
		...(failureMessage ? { error: failureMessage } : {})
	};
}

export function createCodexEventParser(): AgentCliEventParser {
	const itemTypes = new Map<string, string>();
	const streamedItems = new Set<string>();

	return (line) => {
		const event = decodeEvent(line);
		if (!event) return {};
		const item = event.item && typeof event.item === 'object'
			? event.item as Record<string, unknown>
			: {};
		const type = typeof event.type === 'string' ? event.type : '';
		const itemType = typeof item.type === 'string' ? item.type : '';
		const itemId = stringAt(event.item_id) ?? stringAt(item.id);
		if (type === 'item.started' && itemId && itemType) itemTypes.set(itemId, itemType);

		let answer = '';
		if (type === 'item.delta' && itemId &&
			(itemType || itemTypes.get(itemId)) === 'agent_message') {
			const delta = event.delta;
			answer = typeof delta === 'string'
				? delta
				: delta && typeof delta === 'object' && typeof (delta as { text?: unknown }).text === 'string'
					? (delta as { text: string }).text
					: '';
			if (answer) streamedItems.add(itemId);
		} else if (type === 'item.completed' && itemType === 'agent_message') {
			if (!itemId || !streamedItems.has(itemId)) {
				answer = typeof item.text === 'string' ? item.text : nestedText(item.content);
			}
			if (itemId) {
				itemTypes.delete(itemId);
				streamedItems.delete(itemId);
			}
		}

		const failure = event.error && typeof event.error === 'object'
			? event.error as Record<string, unknown>
			: {};
		const failureMessage = (type === 'error' || type === 'turn.failed')
			? typeof event.message === 'string'
				? event.message
				: typeof failure.message === 'string' ? failure.message : undefined
			: undefined;
		return {
			sessionId: stringAt(event.thread_id) ?? stringAt(event.threadId),
			progress: eventProgress(type),
			text: answer || undefined,
			...(failureMessage ? { error: failureMessage } : {})
		};
	};
}

/** Parse a standalone event when no stream state is available. */
export function parseCodexEvent(line: string): AgentCliEvent {
	return createCodexEventParser()(line);
}
