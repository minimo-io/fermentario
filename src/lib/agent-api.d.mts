export type AgentApiRoute = {
	path: string;
	query: string[];
	description: string;
};

export function matchAgentApiRead(
	path: unknown,
	query: unknown
): AgentApiRoute | null;

export function agentApiCatalog(): AgentApiRoute[];
