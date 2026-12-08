<script lang="ts">
	import { onMount } from 'svelte';
	import { showToast } from '$lib/toast.svelte';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	type Agent = { id: 'opencode' | 'codex'; version: string };
	type SkillStatus = {
		state: 'missing' | 'current' | 'update-available' | 'modified' | 'unknown';
		currentVersion: string;
		installedVersion: string | null;
	};
	let agents = $state<Agent[]>([]);
	let selected = $state<string | null>(null);
	let skill = $state<SkillStatus | null>(null);
	let loading = $state(true);
	let saving = $state(false);
	let installing = $state(false);
	let error = $state('');

	onMount(() => void load());
	async function load() {
		loading = true;
		error = '';
		try {
			const response = await fetch('/api/agents', { cache: 'no-store' });
			const data = await response.json() as { agents: Agent[]; selected: string | null; skill: SkillStatus | null; error?: string };
			if (!response.ok) throw new Error(data.error ?? 'Could not detect installed agents.');
			agents = data.agents;
			selected = data.selected;
			skill = data.skill;
		} catch (cause) {
			error = (cause as Error).message;
		} finally {
			loading = false;
		}
	}
	async function choose(provider: string | null) {
		saving = true;
		error = '';
		try {
			const response = await fetch('/api/agents', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ provider })
			});
			const data = await response.json() as { selected?: string | null; error?: string };
			if (!response.ok) throw new Error(data.error ?? 'Could not save the agent.');
			selected = data.selected ?? null;
			await load();
			showToast(selected ? `${selected} selected.` : 'Agent selection cleared.', 'success');
		} catch (cause) {
			error = (cause as Error).message;
		} finally {
			saving = false;
		}
	}
	async function manageSkill(action: 'install-skill' | 'update-skill') {
		if (!selected) return;
		installing = true;
		error = '';
		try {
			const response = await fetch('/api/agents', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action, provider: selected })
			});
			const data = await response.json() as { error?: string; version?: string };
			if (!response.ok) throw new Error(data.error ?? 'Could not install the skill.');
			await load();
			showToast(`Fermentario skill v${data.version} is ready. Reload the agent to use it.`, 'success');
		} catch (cause) {
			error = (cause as Error).message;
		} finally {
			installing = false;
		}
	}
</script>

<section class="space-y-4" aria-label="Agents">
	<div>
		<h3 class="text-sm font-semibold text-stone-800 dark:text-stone-200">Local code agents</h3>
		<p class="mt-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
			Choose an agent installed on the computer that runs this server. The chat can read notes, principles and pending tasks through Fermentario’s API. It cannot change your data.
		</p>
	</div>
	{#if loading}
		<p class="text-xs text-stone-500 dark:text-stone-400">Detecting installed agents…</p>
	{:else if agents.length === 0}
		<p class="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">No supported agent was found on the server. Install OpenCode or Codex CLI, then reload this panel.</p>
	{:else}
		<div class="space-y-2">
			{#each agents as agent (agent.id)}
				<button type="button" disabled={saving} aria-pressed={selected === agent.id} onclick={() => void choose(agent.id)} class="flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left {selected === agent.id ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30' : 'border-stone-200 hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800'}">
					<span class="grid h-9 w-9 place-items-center rounded-xl bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200"><MessageCircle class="h-4 w-4" /></span>
					<span class="min-w-0 flex-1">
						<span class="block text-sm font-medium text-stone-800 dark:text-stone-100">{agent.id === 'opencode' ? 'OpenCode' : 'Codex'}</span>
						<span class="block text-[11px] text-stone-500 dark:text-stone-400">{agent.version}</span>
					</span>
					{#if selected === agent.id}<span class="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Active</span>{/if}
				</button>
			{/each}
		</div>
	{/if}
	{#if selected}
		<div class="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
			<p class="text-xs font-medium text-stone-700 dark:text-stone-200">Fermentario API skill</p>
			{#if !skill}
				<p class="mt-1 text-[11px] text-stone-500 dark:text-stone-400">Could not read the skill version.</p>
			{:else if skill.state === 'missing'}
				<p class="mt-1 text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">Not installed. Install version {skill.currentVersion} in the selected agent’s skill directory.</p>
				<button type="button" disabled={installing} onclick={() => void manageSkill('install-skill')} class="mt-3 rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800">{installing ? 'Installing…' : `Install v${skill.currentVersion}`}</button>
			{:else if skill.state === 'current'}
				<p class="mt-1 text-[11px] leading-relaxed text-emerald-700 dark:text-emerald-300">Installed version {skill.installedVersion ?? skill.currentVersion} is up to date.</p>
			{:else if skill.state === 'update-available'}
				<p class="mt-1 text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">Version {skill.installedVersion} is installed. Version {skill.currentVersion} is available.</p>
				<button type="button" disabled={installing} onclick={() => void manageSkill('update-skill')} class="mt-3 rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800">{installing ? 'Updating…' : `Update to v${skill.currentVersion}`}</button>
			{:else if skill.state === 'modified'}
				<p class="mt-1 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">Local edits detected. Fermentario will not overwrite them; review and merge changes manually.</p>
			{:else}
				<p class="mt-1 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">An unmanaged skill exists. Its version is unknown, so automatic updates are disabled to protect your file.</p>
			{/if}
			<p class="mt-2 text-[10px] text-stone-400">After install or update, reload the selected agent.</p>
		</div>
	{/if}
	{#if error}<p role="alert" class="text-xs text-rose-600 dark:text-rose-400">{error}</p>{/if}
</section>
