<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { fade, fly, slide } from 'svelte/transition';
	import Send from '@lucide/svelte/icons/send';
	import X from '@lucide/svelte/icons/x';
	import Settings2 from '@lucide/svelte/icons/settings-2';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Square from '@lucide/svelte/icons/square';
	import SquarePen from '@lucide/svelte/icons/square-pen';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { BACKDROP_MS, PANEL_MS, PANEL_Y, motionMs } from '$lib/motion';
	import { miniApps } from '$lib/mini-apps.svelte';
	import {
		compactAgentHistory,
		isLegacyOpenCodeAgentError,
		type AgentTurn
	} from '$lib/agent-chat';
	import { renderChatMarkdown } from '$lib/chat-markdown';

	type SkillStatus = {
		state: 'missing' | 'current' | 'update-available' | 'modified' | 'unknown';
		currentVersion: string;
		installedVersion: string | null;
	};
	type AgentModel = { id: string; label: string };
	type AgentStatus = {
		agents: { id: string; version: string; models: AgentModel[] }[];
		selected: string | null;
		selectedModel: string;
		skill: SkillStatus | null;
	};
	type PersistedChat = {
		version: 1;
		turns: AgentTurn[];
		sessions: Record<string, string>;
	};
	let { open, onClose }: { open: boolean; onClose: () => void } = $props();

	let turns = $state<AgentTurn[]>([]);
	let sessions = $state<Record<string, string>>({});
	let input = $state('');
	let busy = $state(false);
	let error = $state('');
	let storageError = $state('');
	let progress = $state('');
	let status = $state<AgentStatus | null>(null);
	let savingSelection = $state(false);
	let conversation = $state<HTMLDivElement | null>(null);
	let inputEl = $state<HTMLTextAreaElement | null>(null);
	let storageKey = $state('');
	let restored = $state(false);
	let confirmingNew = $state(false);
	let cleanupWarning = $state('');
	let agentSettingsOpen = $state(false);
	let activeRequest: AbortController | null = null;
	let activeSend: Promise<void> | null = null;

	function restoreConversation(value: unknown): PersistedChat | null {
		if (!value || typeof value !== 'object') return null;
		const saved = value as Partial<PersistedChat>;
		if (saved.version !== 1 || !Array.isArray(saved.turns)) return null;
		const restoredTurns = saved.turns
			.filter((turn): turn is AgentTurn => !!turn && typeof turn === 'object' &&
				(turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string')
			.slice(-500)
			.map((turn) => ({ role: turn.role, content: turn.content.slice(0, 20_000) }));
		const restoredSessions: Record<string, string> = {};
		if (saved.sessions && typeof saved.sessions === 'object') {
			for (const [provider, id] of Object.entries(saved.sessions)) {
				if (typeof id === 'string' && id.length <= 200) restoredSessions[provider] = id;
			}
		}
		return { version: 1, turns: restoredTurns, sessions: restoredSessions };
	}

	function saveConversation(key = storageKey) {
		if (!key || !restored) return;
		try {
			localStorage.setItem(key, JSON.stringify({ version: 1, turns, sessions } satisfies PersistedChat));
			storageError = '';
		} catch {
			storageError = 'The browser could not save this conversation. Check available storage.';
		}
	}

	async function loadStatus() {
		const response = await fetch('/api/agents?models=1', { cache: 'no-store' });
		const data = await response.json() as AgentStatus & { error?: string };
		if (!response.ok) throw new Error(data.error ?? 'Could not check the configured agent.');
		status = data;
	}

	async function initialize() {
		try {
			const [, journalResponse] = await Promise.all([
				loadStatus(),
				fetch('/api/journal', { cache: 'no-store' })
			]);
			if (!journalResponse.ok) throw new Error('Could not find the active journal.');
			const journalStatus = await journalResponse.json() as {
				state?: string;
				journal?: { id?: string };
			};
			const journalId = journalStatus.state === 'active' ? journalStatus.journal?.id : null;
			if (!journalId) throw new Error('Open an active journal before using the agent chat.');
			storageKey = `fermentario.agent-chat.v1:${journalId}`;
			const stored = localStorage.getItem(storageKey);
			if (stored) {
				const conversationState = restoreConversation(JSON.parse(stored));
				if (conversationState) {
					turns = conversationState.turns;
					sessions = conversationState.sessions;
				}
			}
		} catch (cause) {
			error = (cause as Error).message || 'Could not restore the agent conversation.';
		} finally {
			restored = true;
		}
	}

	let initialized = false;

	// The modal stays mounted while minimized so a running answer can finish.
	// Restore the conversation once and refresh harness/model choices on reopen.
	// A prompt seeded from another view (such as a book passage) lands in the
	// input once: the user can edit it, or send it as is.
	$effect(() => {
		const seed = miniApps.agentChatSeed;
		if (!open || !seed) return;
		miniApps.consumeAgentChatSeed(seed.id);
		input = seed.text;
		error = '';
		void tick().then(() => {
			if (!inputEl) return;
			inputEl.focus();
			inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
		});
	});

	$effect(() => {
		if (!open) return;
		miniApps.agentChatUnread = false;
		if (!initialized) {
			initialized = true;
			void initialize();
			return;
		}
		// Settings may have changed the agent or installed a new model while
		// the modal stayed mounted. Refresh the choices on each open.
		void loadStatus().catch(() => {});
	});

	onMount(() => () => {
		saveConversation();
		activeRequest?.abort();
	});

	$effect(() => {
		const key = storageKey;
		const ready = restored;
		const snapshot = JSON.stringify({ version: 1, turns, sessions } satisfies PersistedChat);
		if (!key || !ready) return;
		const timer = setTimeout(() => {
			try {
				localStorage.setItem(key, snapshot);
				storageError = '';
			} catch {
				storageError = 'The browser could not save this conversation. Check available storage.';
			}
		}, 250);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		void turns.map((turn) => turn.content.length).join(',');
		if (conversation) conversation.scrollTop = conversation.scrollHeight;
	});

	function closeChat() {
		confirmingNew = false;
		saveConversation();
		onClose();
	}

	function stopAnswer() {
		activeRequest?.abort();
	}

	function agentLabel(id: string): string {
		if (id === 'opencode') return 'OpenCode';
		if (id === 'codex') return 'Codex';
		return id;
	}

	const selectedAgent = $derived(status?.agents.find((agent) => agent.id === status?.selected) ?? null);

	const modelGroups = $derived.by(() => {
		const groups = new Map<string, AgentModel[]>();
		for (const model of selectedAgent?.models ?? []) {
			const slash = model.id.indexOf('/');
			const group = slash > 0 ? model.id.slice(0, slash) : 'Models';
			const list = groups.get(group);
			if (list) list.push(model);
			else groups.set(group, [model]);
		}
		return [...groups].map(([label, models]) => ({ label, models }));
	});

	function modelLabel(model: AgentModel): string {
		const slash = model.id.indexOf('/');
		return slash > 0 ? model.id.slice(slash + 1) : model.label;
	}

	async function chooseAgent(id: string) {
		if (!status || savingSelection || busy || id === status.selected) return;
		savingSelection = true;
		error = '';
		try {
			const response = await fetch('/api/agents', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ provider: id })
			});
			const data = await response.json() as { error?: string };
			if (!response.ok) throw new Error(data.error ?? 'Could not save the agent.');
			await loadStatus();
		} catch (cause) {
			error = (cause as Error).message || 'Could not save the agent.';
			await loadStatus().catch(() => {});
		} finally {
			savingSelection = false;
		}
	}

	async function chooseModel(model: string) {
		if (!status?.selected || savingSelection || busy || model === status.selectedModel) return;
		savingSelection = true;
		error = '';
		try {
			const response = await fetch('/api/agents', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ provider: status.selected, model })
			});
			const data = await response.json() as { selectedModel?: string; error?: string };
			if (!response.ok) throw new Error(data.error ?? 'Could not save the model.');
			status = { ...status, selectedModel: data.selectedModel ?? '' };
		} catch (cause) {
			error = (cause as Error).message || 'Could not save the model.';
			await loadStatus().catch(() => {});
		} finally {
			savingSelection = false;
		}
	}

	function addAssistantText(text: string, stream: { value: boolean }) {
		if (!stream.value) {
			turns = [...turns, { role: 'assistant', content: text }];
			stream.value = true;
			return;
		}
		const next = [...turns];
		const last = next[next.length - 1];
		if (last?.role === 'assistant') {
			next[next.length - 1] = { ...last, content: last.content + text };
			turns = next;
		}
	}

	function send() {
		if (busy) return;
		const task = runSend();
		activeSend = task;
		void task.finally(() => {
			if (activeSend === task) activeSend = null;
		});
	}

	async function runSend() {
		const question = input.trim();
		if (!question || busy || !restored || !storageKey || !status?.selected) return;
		input = '';
		error = '';
		progress = 'Starting the selected harness…';
		turns = [...turns, { role: 'user', content: question }];
		saveConversation();
		busy = true;
		miniApps.agentChatActive = true;
		const controller = new AbortController();
		activeRequest = controller;
		const assistantOpen = { value: false };
		try {
			if (controller.signal.aborted) return;
			const provider = status.selected;
			let retriedLegacySession = false;
			while (true) {
				const sessionId = sessions[provider] ?? null;
				// Keep a compact recovery seed with resumed requests. The server
				// ignores it unless an older OpenCode session cannot be resumed.
				const seed = compactAgentHistory(turns);
				const response = await fetch('/api/agents', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					signal: controller.signal,
					body: JSON.stringify({
						message: question,
						sessionId,
						history: seed,
						historyOmitted: Math.max(0, turns.length - seed.length)
					})
				});
				if (!response.ok) {
					const data = await response.json().catch(() => null) as { error?: string } | null;
					throw new Error(data?.error ?? 'The agent could not answer.');
				}
				if (!response.body) throw new Error('The agent did not open a response stream.');
				progress = 'Waiting for the agent…';
				const reader = response.body.getReader();
				const decoder = new TextDecoder();
				let buffer = '';
				let completed = false;
				let streamError = '';
				const handleBlock = (block: string) => {
					const data = block.split(/\r?\n/)
						.filter((line) => line.startsWith('data:'))
						.map((line) => line.slice(5).trim())
						.join('\n');
					if (!data) return;
					const event = JSON.parse(data) as {
						type?: string; message?: string; sessionId?: string; text?: string;
					};
					if (event.type === 'progress' && event.message) progress = event.message;
					else if (event.type === 'session' && event.sessionId) {
						sessions = { ...sessions, [provider]: event.sessionId };
						saveConversation();
					} else if (event.type === 'delta' && event.text) {
						progress = '';
						addAssistantText(event.text, assistantOpen);
					} else if (event.type === 'done') {
						completed = true;
						progress = '';
						saveConversation();
						if (!open) miniApps.agentChatUnread = true;
					} else if (event.type === 'error') {
						streamError = event.message ?? 'The agent could not answer.';
					}
				};
				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					buffer += decoder.decode(value, { stream: true });
					let split = buffer.indexOf('\n\n');
					while (split >= 0) {
						handleBlock(buffer.slice(0, split));
						buffer = buffer.slice(split + 2);
						split = buffer.indexOf('\n\n');
					}
				}
				buffer += decoder.decode();
				if (buffer.trim()) handleBlock(buffer);
				if (
					!retriedLegacySession &&
					provider === 'opencode' &&
					sessionId &&
					!assistantOpen.value &&
					isLegacyOpenCodeAgentError(streamError)
				) {
					retriedLegacySession = true;
					const nextSessions = { ...sessions };
					delete nextSessions[provider];
					sessions = nextSessions;
					saveConversation();
					progress = 'Restoring this conversation in a new session…';
					continue;
				}
				if (streamError) throw new Error(streamError);
				if (!completed) throw new Error('The agent response ended before it was complete.');
				break;
			}
		} catch (cause) {
			if ((cause as Error).name !== 'AbortError') error = (cause as Error).message || 'The agent could not answer.';
		} finally {
			busy = false;
			miniApps.agentChatActive = false;
			progress = '';
			activeRequest = null;
			saveConversation();
		}
	}

	function requestNewConversation() {
		if (!restored) return;
		if (turns.length === 0 && Object.keys(sessions).length === 0) {
			input = '';
			error = '';
			return;
		}
		confirmingNew = true;
	}

	async function startNewConversation() {
		confirmingNew = false;
		cleanupWarning = '';
		const oldSessions = { ...sessions };
		activeRequest?.abort();
		if (activeSend) await activeSend;
		turns = [];
		sessions = {};
		input = '';
		error = '';
		progress = '';
		saveConversation();
		const failed: string[] = [];
		for (const [provider, sessionId] of Object.entries(oldSessions)) {
			let deleted = false;
			for (let attempt = 0; attempt < 3 && !deleted; attempt++) {
				if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 600));
				try {
					const response = await fetch('/api/agents', {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify({ action: 'delete-session', provider, sessionId })
					});
					if (response.ok) deleted = true;
					else if (response.status !== 429) break;
				} catch {
					break;
				}
			}
			if (!deleted) failed.push(provider);
		}
		if (failed.length > 0) {
			cleanupWarning = `The saved conversation was reset, but the old ${failed.join(', ')} session could not be deleted on the server.`;
		}
	}
</script>

{#if open}
<div
	class="fixed inset-0 z-[60] flex items-end justify-center bg-stone-900/40 p-0 backdrop-blur-md dark:bg-black/60 sm:items-center sm:p-4"
	role="dialog" aria-modal="true" aria-label="Ask" tabindex="-1"
	onclick={(event) => { if (event.target === event.currentTarget) closeChat(); }}
	onkeydown={(event) => { if (event.key === 'Escape') closeChat(); }}
	transition:fade={{ duration: motionMs(BACKDROP_MS) }}
>
	<section class="flex h-[min(88dvh,760px)] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-stone-900 sm:rounded-2xl" transition:fly={{ y: PANEL_Y, duration: motionMs(PANEL_MS) }}>
		<header class="shrink-0 border-b border-stone-200 px-4 py-3 dark:border-stone-800">
			<div class="flex items-center gap-3">
				<span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200"><MessageCircle class="h-4 w-4" /></span>
				<div class="min-w-0 flex-1">
					<h2 class="text-sm font-semibold text-stone-900 dark:text-stone-100">Ask</h2>
					<p class="truncate text-xs text-stone-500 dark:text-stone-400">
						{!restored ? 'Loading conversation…' : storageKey ? 'Conversation saved in this browser' : status?.agents.length ? 'Choose the agent and model that answer.' : 'No supported agent installed.'}
					</p>
				</div>
				<button type="button" class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 disabled:opacity-40 dark:hover:bg-stone-800" aria-label="Start a new conversation" title="Start a new conversation" disabled={!restored} onclick={requestNewConversation}><SquarePen class="h-4 w-4" /></button>
				{#if restored && status?.agents.length}
					<button
						type="button"
						class="flex h-8 shrink-0 items-center gap-0.5 rounded-full px-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
						aria-label="Configure harness and model"
						title="Configure harness and model"
						aria-expanded={agentSettingsOpen}
						onclick={() => (agentSettingsOpen = !agentSettingsOpen)}
					>
						<Settings2 class="h-4 w-4" />
						<ChevronDown class="h-3 w-3 transition-transform duration-200 motion-reduce:transition-none {agentSettingsOpen ? 'rotate-180' : ''}" />
					</button>
				{/if}
				<button type="button" class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Close" onclick={closeChat}><X class="h-4 w-4" /></button>
			</div>
			{#if restored && status?.agents.length}
				{#if agentSettingsOpen}
					<div id="agent-chat-settings" transition:slide={{ duration: motionMs(180) }} class="mt-2.5">
						<div class="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
							<label class="flex min-w-0 flex-1 items-center gap-1.5">
								<span class="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-stone-400">Harness</span>
								<select
									class="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-base text-stone-700 outline-none focus:border-stone-400 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
									aria-label="Harness"
									value={status.selected ?? ''}
									disabled={savingSelection || busy}
									onchange={(event) => void chooseAgent(event.currentTarget.value)}
								>
									{#if !status.selected}<option value="" disabled>Choose a harness</option>{/if}
									{#each status.agents as agent (agent.id)}
										<option value={agent.id}>{agentLabel(agent.id)}</option>
									{/each}
								</select>
							</label>
							<label class="flex min-w-0 flex-[1.4] items-center gap-1.5">
								<span class="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-stone-400">Model</span>
								<select
									class="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-base text-stone-700 outline-none focus:border-stone-400 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
									aria-label="Model"
									value={status.selectedModel}
									disabled={savingSelection || busy || !status.selected}
									onchange={(event) => void chooseModel(event.currentTarget.value)}
								>
									<option value="">Use harness default</option>
									{#each modelGroups as group (group.label)}
										<optgroup label={group.label}>
											{#each group.models as model (model.id)}
												<option value={model.id}>{modelLabel(model)}</option>
											{/each}
										</optgroup>
									{/each}
								</select>
							</label>
							{#if savingSelection}<LoaderCircle class="h-3.5 w-3.5 shrink-0 animate-spin self-center text-stone-400" aria-label="Saving selection" />{/if}
						</div>
						{#if status.selected && selectedAgent && selectedAgent.models.length === 0}
							<p class="mt-1 text-[10px] text-stone-400">The model list is unavailable. The harness default will answer.</p>
						{/if}
					</div>
				{/if}
			{:else if restored && status && status.agents.length === 0}
				<p class="mt-2 text-[11px] text-amber-700 dark:text-amber-300">No supported harness is installed on this server. Install OpenCode or Codex CLI, then reload.</p>
			{/if}
		</header>
		<div bind:this={conversation} class="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto px-4 py-5">
			{#if !restored}
				<p class="mt-8 text-center text-xs text-stone-500" aria-live="polite">Restoring the saved conversation…</p>
			{:else if turns.length === 0}
				<div class="mx-auto mt-8 max-w-md text-center">
					<h3 class="text-base font-semibold text-stone-800 dark:text-stone-100">What would you like to explore?</h3>
					<p class="mt-2 text-sm text-stone-500 dark:text-stone-400">Ask about your journal or the code. The agent has the same access as OpenCode in a terminal: it can read and change notes, files and code.</p>
					<div class="mt-5 flex flex-wrap justify-center gap-2">
						{#each ['Summarize my latest notes', 'What principles guide me?', 'What tasks are still open?'] as suggestion}
							<button class="rounded-full border border-stone-200 px-3 py-1.5 text-xs text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800" onclick={() => (input = suggestion)}>{suggestion}</button>
						{/each}
					</div>
				</div>
			{/if}
			{#each turns as turn, i (`${i}-${turn.role}`)}
				<div class="flex {turn.role === 'user' ? 'justify-end' : 'justify-start'}">
					{#if turn.role === 'user'}
						<div class="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl bg-stone-900 px-4 py-3 text-sm leading-relaxed text-white dark:bg-stone-700">{turn.content}</div>
					{:else}
						<div class="note-markdown chat-markdown max-w-[88%] break-words rounded-2xl bg-stone-100 px-4 py-3 text-sm leading-relaxed text-stone-800 dark:bg-stone-800 dark:text-stone-100">{@html renderChatMarkdown(turn.content)}</div>
					{/if}
				</div>
			{/each}
			{#if !busy && turns.at(-1)?.role === 'user'}
				<p class="text-[11px] text-stone-400" role="status">The last question has no saved answer. You can ask it again.</p>
			{/if}
			{#if busy}
				<p class="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400" aria-live="polite">
					<LoaderCircle class="h-3.5 w-3.5 animate-spin" />{progress || 'The agent is working…'}
				</p>
			{/if}
			{#if error}<p role="alert" class="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>{/if}
			{#if storageError}<p role="alert" class="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{storageError}</p>{/if}
			{#if cleanupWarning}<p role="alert" class="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{cleanupWarning}</p>{/if}
		</div>
		<form class="shrink-0 border-t border-stone-200 p-3 dark:border-stone-800" onsubmit={(event) => { event.preventDefault(); void send(); }}>
			<div class="flex items-end gap-2 rounded-2xl border border-stone-300 bg-white p-2 dark:border-stone-700 dark:bg-stone-950">
				<textarea bind:this={inputEl} bind:value={input} rows="2" maxlength="2000" aria-label="Ask a question" placeholder="Ask about your Fermentario data…" class="max-h-32 min-h-10 min-w-0 flex-1 resize-y bg-transparent px-2 py-1 text-base text-stone-900 outline-none placeholder:text-stone-400 dark:text-stone-100" onkeydown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }}></textarea>
			{#if busy}
				<button type="button" aria-label="Stop the answer" onclick={stopAnswer} class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stone-900 text-white dark:bg-stone-700"><Square class="h-4 w-4" /></button>
			{:else}
				<button type="submit" aria-label="Send question" disabled={!input.trim() || !status?.selected || !storageKey || !restored} class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stone-900 text-white disabled:opacity-40 dark:bg-stone-700"><Send class="h-4 w-4" /></button>
			{/if}
			</div>
			<p class="mt-1.5 px-2 text-[10px] text-stone-400">Full agent access · saved on this browser · Shift+Enter for a new line</p>
		</form>
	</section>
</div>

{#if confirmingNew}
	<ConfirmDialog
		topmost
		title="Start a new conversation?"
		message="This discards the saved transcript in this browser and deletes the old agent session on the server. You cannot undo it."
		confirmLabel="Start new"
		onConfirm={() => void startNewConversation()}
		onCancel={() => (confirmingNew = false)}
	/>
{/if}
{/if}
