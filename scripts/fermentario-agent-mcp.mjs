import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { agentApiCatalog, matchAgentApiRead } from '../src/lib/agent-api.mjs';
const API_URL = process.env.FERMENTARIO_AGENT_READ_URL;
const API_TOKEN = process.env.FERMENTARIO_AGENT_TOKEN;

function result(id, value) {
	process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result: value })}\n`);
}

function error(id, code, message) {
	process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } })}\n`);
}

async function readApi(path, query) {
	if (!API_URL || !API_TOKEN) throw new Error('The read-only Fermentario API is not connected.');
	const route = matchAgentApiRead(path, query);
	if (!route) throw new Error('That route or query is not available to the read-only Fermentario API tool.');

	const response = await fetch(API_URL, {
		method: 'POST',
		headers: {
			accept: 'application/json',
			'content-type': 'application/json',
			authorization: `Bearer ${API_TOKEN}`
		},
		body: JSON.stringify({ path, query }),
		signal: AbortSignal.timeout(20_000)
	});
	const payload = await response.json().catch(() => null);
	if (!response.ok || !payload || payload.error) {
		throw new Error(payload?.error ?? `The Fermentario API returned status ${response.status}.`);
	}
	return payload;
}

async function handle(message) {
	if (!message || typeof message !== 'object' || Array.isArray(message)) return;
	const { id, method, params = {} } = message;
	if (typeof method !== 'string') {
		if (id !== undefined) error(id, -32600, 'Invalid JSON-RPC request.');
		return;
	}
	if (id === undefined) return;

	if (method === 'initialize') {
		result(id, {
			protocolVersion: '2024-11-05',
			capabilities: { tools: { listChanged: false } },
			serverInfo: { name: 'fermentario-read-only-api', version: '1.0.0' },
			instructions: [
				'Use this tool for current Fermentario journal data. Every api_get call makes a fresh HTTP GET request to the active journal API.',
				'Only the listed read-only data routes are available. Never use writes, credentials, security settings, files, or another source for journal data.',
				'For complete paginated results, follow each nextCursor until hasMore is false. Do not call live quote-refresh options.'
			].join(' ')
		});
		return;
	}
	if (method === 'ping') {
		result(id, {});
		return;
	}
	if (method === 'tools/list') {
		result(id, {
			tools: [
				{
					name: 'catalog',
					description: 'List current, read-only Fermentario journal API routes and supported query parameters. Use this to choose the right API endpoint.',
					annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
					inputSchema: { type: 'object', properties: {}, additionalProperties: false }
				},
				{
					name: 'api_get',
					description: 'Call one allowlisted Fermentario journal data API route using HTTP GET. This reads live data now; it is not a cached snapshot. Use limit/before/before_id and continue until hasMore is false when a complete paginated result is needed. Writes, credentials, security settings, files and live quote refreshes are blocked.',
					annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
					inputSchema: {
						type: 'object',
						properties: {
							path: {
								type: 'string',
								description: 'Exact API path from catalog, such as /api/notes or /api/notes/{id}. Do not include a query string.'
							},
							query: {
								type: 'object',
								description: 'Optional query parameters supported by that route. Values must be strings.',
								additionalProperties: { type: 'string' }
							}
						},
						required: ['path'],
						additionalProperties: false
					}
				}
			]
		});
		return;
	}
	if (method === 'tools/call') {
		const name = params?.name;
		const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
		try {
			let value;
			if (name === 'catalog') {
				value = {
					source: 'Fermentario HTTP API; fetched when each tool is called.',
					routes: agentApiCatalog()
				};
			} else if (name === 'api_get') {
				value = await readApi(args.path, args.query ?? {});
			} else {
				throw new Error('Unknown Fermentario API tool.');
			}
			result(id, {
				// Send the payload once. `structuredContent` would repeat the same
				// JSON and double the tokens in a long agent run.
				content: [{ type: 'text', text: JSON.stringify(value) }],
				isError: false
			});
		} catch (cause) {
			result(id, {
				content: [{ type: 'text', text: (cause instanceof Error ? cause.message : 'The API request failed.').slice(0, 500) }],
				isError: true
			});
		}
		return;
	}
	error(id, -32601, 'Method not found.');
}

function main() {
	const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
	input.on('line', (line) => {
		try {
			void handle(JSON.parse(line)).catch(() => {});
		} catch {
			error(null, -32700, 'Parse error.');
		}
	});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
