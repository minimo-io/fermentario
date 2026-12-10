import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { agentApiCatalog, matchAgentApiRead } from '../src/lib/agent-api.mjs';
import { buildAgentArgs } from '../src/lib/agent-cli.ts';
import { parseCodexModels, parseOpenCodeModels } from '../src/lib/agent-models.ts';

test('OpenCode model catalog keeps unique, valid model ids', () => {
	assert.deepEqual(
		parseOpenCodeModels('provider/model\nprovider/model\nprovider/second#fast\nnot-a-model\n--model malicious'),
		[
			{ id: 'provider/model', label: 'provider/model' },
			{ id: 'provider/second#fast', label: 'provider/second#fast' }
		]
	);
});

test('Codex model catalog excludes hidden, unsupported and invalid entries', () => {
	const models = parseCodexModels(JSON.stringify({
		models: [
			{ slug: 'gpt-6-luna', display_name: 'GPT-6 Luna', visibility: 'list', supported_in_api: true },
			{ slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide', supported_in_api: true },
			{ slug: 'not supported', display_name: 'Invalid', visibility: 'list', supported_in_api: true },
			{ slug: 'gpt-unavailable', display_name: 'Unavailable', visibility: 'list', supported_in_api: false }
		]
	}));
	assert.deepEqual(models, [{ id: 'gpt-6-luna', label: 'GPT-6 Luna' }]);
});

test('agent CLI args pass the selected model for new and resumed sessions', () => {
	const base = {
		scriptPath: '/repo/scripts/fermentario-agent-mcp.mjs',
		serverName: 'fermentario_chat_test',
		model: 'opencode-go/model-fast',
		prompt: 'Answer briefly.',
		cwd: '/repo',
		nodePath: '/usr/bin/node'
	};
	const openCodeNew = buildAgentArgs('opencode', { ...base, sessionId: null });
	assert.deepEqual(openCodeNew.slice(-3), ['--model', 'opencode-go/model-fast', 'Answer briefly.']);

	const openCodeResume = buildAgentArgs('opencode', { ...base, sessionId: 'ses_12345678' });
	assert.deepEqual(openCodeResume.slice(-3), ['--session', 'ses_12345678', 'Answer briefly.']);

	const codexNew = buildAgentArgs('codex', { ...base, model: 'gpt-6-luna', sessionId: null });
	assert.ok(codexNew.includes('--model'));
	assert.ok(codexNew.includes('gpt-6-luna'));
	assert.ok(codexNew.includes('--json'));

	const codexResume = buildAgentArgs('codex', { ...base, model: 'gpt-6-luna', sessionId: '12345678-1234-4123-8123-123456789abc' });
	const resumeAt = codexResume.indexOf('resume');
	assert.ok(resumeAt >= 0);
	assert.deepEqual(codexResume.slice(resumeAt, resumeAt + 5), [
		'resume', '--model', 'gpt-6-luna', '12345678-1234-4123-8123-123456789abc', '--json'
	]);
});

test('catalog provides current read-only APIs across Fermentario data areas', () => {
	const paths = agentApiCatalog().map((route) => route.path);
	for (const path of [
		'/api/notes',
		'/api/principles',
		'/api/todo/groups/{id}/items',
		'/api/books/{id}/notes',
		'/api/time-tracker',
		'/api/holdings',
		'/api/stocks/items',
		'/api/trading/orders',
		'/api/nostr/events'
	]) {
		assert.ok(paths.includes(path), `${path} is available to the agent`);
	}
});

test('allows live note pages and full records with supported query parameters', () => {
	assert.equal(
		matchAgentApiRead('/api/notes', { limit: '100', before: '123', before_id: 'note-1' })?.path,
		'/api/notes'
	);
	assert.equal(matchAgentApiRead('/api/notes/note-1', {})?.path, '/api/notes/{id}');
	assert.equal(
		matchAgentApiRead('/api/notes/note-1/comments', {})?.path,
		'/api/notes/{id}/comments'
	);
});

test('blocks unknown routes, write-adjacent query options and unsafe input', () => {
	for (const [path, query] of [
		['/api/config/admin', {}],
		['/api/export', {}],
		['/api/quotes/ripio', {}],
		['/api/notes/note-1/print', {}],
		['/api/notes/note-1/../config/admin', {}],
		['/api/notes', { refresh: '1' }],
		['/api/trading/summary', { refresh: '1' }],
		['/api/notes?limit=100', {}],
		['/api/notes', { limit: 100 }]
	] as const) {
		assert.equal(matchAgentApiRead(path, query), null, `${path} is rejected`);
	}
});

test('MCP server lists the API tools and catalog without an agent call', async () => {
	const child = spawn(process.execPath, ['scripts/fermentario-agent-mcp.mjs'], {
		cwd: process.cwd(),
		stdio: ['pipe', 'pipe', 'pipe']
	});
	const pending = new Map<number, (value: Record<string, unknown>) => void>();
	const lines = createInterface({ input: child.stdout });
	lines.on('line', (line) => {
		const response = JSON.parse(line) as { id?: number } & Record<string, unknown>;
		if (typeof response.id === 'number') pending.get(response.id)?.(response);
	});
	const request = (id: number, method: string, params = {}) => new Promise<Record<string, unknown>>((resolve) => {
		pending.set(id, resolve);
		child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
	});

	try {
		const initialized = await request(1, 'initialize', {
			protocolVersion: '2024-11-05',
			capabilities: {},
			clientInfo: { name: 'test', version: '1' }
		});
		assert.equal((initialized.result as { protocolVersion: string }).protocolVersion, '2024-11-05');
		const listed = await request(2, 'tools/list');
		const returnedTools = (listed.result as {
			tools: { name: string; annotations?: { readOnlyHint?: boolean } }[]
		}).tools;
		const tools = returnedTools.map((tool) => tool.name);
		assert.deepEqual(tools, ['catalog', 'api_get']);
		assert.ok(returnedTools.every((tool) => tool.annotations?.readOnlyHint));
		const catalog = await request(3, 'tools/call', { name: 'catalog', arguments: {} });
		const text = (catalog.result as { content: { text: string }[] }).content[0].text;
		const returned = JSON.parse(text) as { routes: { path: string }[] };
		assert.ok(returned.routes.some((route) => route.path === '/api/notes'));
	} finally {
		lines.close();
		child.kill('SIGTERM');
	}
});
