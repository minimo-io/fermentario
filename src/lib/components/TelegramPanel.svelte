<script lang="ts">
	import { onMount } from 'svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { showToast } from '$lib/toast.svelte';

	type TelegramSettings = {
		configured: boolean;
		enabled: boolean;
		sendTime: string;
		timezone: string;
		updatedAt: number;
	};

	let settings = $state<TelegramSettings>({
		configured: false,
		enabled: false,
		sendTime: '09:00',
		timezone: 'UTC',
		updatedAt: 0
	});
	let botToken = $state('');
	let chatId = $state('');
	let saving = $state(false);
	let testing = $state(false);
	let error = $state('');
	let timezones = $state<string[]>(['UTC', 'America/Montevideo']);

	onMount(() => {
		try {
			const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] };
			timezones = [...new Set(['UTC', ...(intl.supportedValuesOf?.('timeZone') ?? []), 'America/Montevideo'])].sort();
			settings.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
		} catch {}
		void load();
	});

	async function load() {
		try {
			const response = await fetch('/api/config/telegram');
			const data = await response.json();
			if (!response.ok) throw new Error(data.error ?? 'Could not load Telegram settings.');
			settings = data as TelegramSettings;
			if (!settings.updatedAt) {
				try { settings.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch {}
			}
			timezones = [...new Set([...timezones, settings.timezone])].sort();
		} catch (cause) {
			error = (cause as Error).message;
		}
	}

	async function save() {
		saving = true;
		error = '';
		try {
			const response = await fetch('/api/config/telegram', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					botToken,
					chatId,
					enabled: settings.enabled,
					sendTime: settings.sendTime,
					timezone: settings.timezone
				})
			});
			const data = await response.json();
			if (!response.ok) throw new Error(data.error ?? 'Could not save Telegram settings.');
			settings = data as TelegramSettings;
			botToken = '';
			chatId = '';
			showToast('Telegram settings saved.', 'success');
		} catch (cause) {
			error = (cause as Error).message;
		} finally {
			saving = false;
		}
	}

	async function test() {
		testing = true;
		error = '';
		try {
			const response = await fetch('/api/config/telegram/test', { method: 'POST' });
			const data = await response.json();
			if (!response.ok) throw new Error(data.error ?? 'Telegram test failed.');
			showToast('Test message sent.', 'success');
		} catch (cause) {
			error = (cause as Error).message;
		} finally {
			testing = false;
		}
	}
</script>

<section class="space-y-4" aria-label="Telegram">
	<div>
		<h3 class="text-sm font-semibold text-stone-800 dark:text-stone-200">Telegram</h3>
		<p class="mt-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
			The server checks once a minute. It sends one daily message when unread Library bookmarks are pending. Your browser does not need to be open.
		</p>
	</div>

	<label class="block">
		<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">Bot token</span>
		<input bind:value={botToken} type="password" autocomplete="new-password" placeholder={settings.configured ? 'Saved — leave blank to keep' : 'Token from BotFather'} class="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950" />
	</label>
	<label class="block">
		<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">Chat ID</span>
		<input bind:value={chatId} autocomplete="off" placeholder={settings.configured ? 'Saved — leave blank to keep' : 'Telegram chat ID or @channel'} class="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950" />
	</label>

	<label class="flex items-center gap-2 text-sm text-stone-700 dark:text-stone-300">
		<input type="checkbox" bind:checked={settings.enabled} disabled={!settings.configured && !botToken.trim()} class="accent-amber-600" />
		Daily pending-reading reminder
	</label>
	<div class="grid grid-cols-2 gap-3">
		<label>
			<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">Send at</span>
			<input type="time" bind:value={settings.sendTime} class="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-950" />
		</label>
		<label>
			<span class="mb-1 block text-xs font-medium text-stone-500 dark:text-stone-400">Time zone</span>
			<span class="relative block">
				<select bind:value={settings.timezone} aria-label="Time zone" class="w-full appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-9 text-sm dark:border-stone-700 dark:bg-stone-950">
					{#each timezones as timezone (timezone)}
						<option value={timezone}>{timezone}</option>
					{/each}
				</select>
				<ChevronDown aria-hidden="true" class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500 dark:text-stone-400" />
			</span>
		</label>
	</div>

	{#if error}<p role="alert" class="text-xs text-rose-600 dark:text-rose-400">{error}</p>{/if}
	{#if settings.configured}<p class="text-[11px] text-stone-400 dark:text-stone-500">Credentials are stored in this journal and are never returned to the browser.</p>{/if}
	<div class="flex gap-2">
		<button type="button" class="min-h-10 flex-1 rounded-full bg-stone-900 px-4 text-sm font-medium text-white dark:bg-stone-700" disabled={saving} onclick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>
		<button type="button" class="min-h-10 rounded-full border border-stone-300 px-4 text-sm font-medium text-stone-700 disabled:opacity-50 dark:border-stone-700 dark:text-stone-300" disabled={testing || !settings.configured} onclick={() => void test()}>{testing ? 'Sending…' : 'Send test'}</button>
	</div>
</section>
