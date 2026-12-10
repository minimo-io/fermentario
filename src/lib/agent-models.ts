export type AgentModel = { id: string; label: string };

export const AGENT_MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/#+-]{0,99}$/;

/** Parse the one model id OpenCode prints per line. */
export function parseOpenCodeModels(output: string): AgentModel[] {
	const ids = new Set(
		output.split('\n')
			.map((line) => line.trim())
			.filter((line) => line.includes('/') && AGENT_MODEL_ID_PATTERN.test(line))
	);
	return [...ids].map((id) => ({ id, label: id }));
}

/** Parse the visible, API-supported models from `codex debug models`. */
export function parseCodexModels(output: string): AgentModel[] {
	const parsed = JSON.parse(output) as {
		models?: {
			slug?: unknown;
			display_name?: unknown;
			visibility?: unknown;
			supported_in_api?: unknown;
		}[];
	};
	return (parsed.models ?? [])
		.filter((model) =>
			typeof model.slug === 'string' &&
			AGENT_MODEL_ID_PATTERN.test(model.slug) &&
			model.visibility !== 'hide' &&
			model.supported_in_api !== false
		)
		.map((model) => ({
			id: model.slug as string,
			label: typeof model.display_name === 'string' && model.display_name
				? model.display_name
				: model.slug as string
		}));
}
