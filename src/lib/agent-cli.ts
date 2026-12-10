export type AgentProvider = 'opencode' | 'codex';

export type AgentRunOptions = {
	scriptPath: string;
	serverName: string;
	model: string;
	sessionId: string | null;
	prompt: string;
	cwd: string;
	nodePath: string;
};

/** Build CLI args without a shell. The model override applies to new and
 *  resumed sessions; an empty value leaves the harness default unchanged. */
export function buildAgentArgs(provider: AgentProvider, options: AgentRunOptions): string[] {
	const { scriptPath, serverName, model, sessionId, prompt, cwd, nodePath } = options;
	const modelArgs = model ? ['--model', model] : [];
	if (provider === 'opencode') {
		return [
			'--standalone', 'run', '--auto', '--format', 'json',
			...modelArgs,
			...(sessionId ? ['--session', sessionId] : []),
			prompt
		];
	}

	const mcpArgs = [
		'-c', `mcp_servers.${serverName}.command=${JSON.stringify(nodePath)}`,
		'-c', `mcp_servers.${serverName}.args=[${JSON.stringify(scriptPath)}]`,
		'-c', `mcp_servers.${serverName}.env_vars=["FERMENTARIO_AGENT_READ_URL","FERMENTARIO_AGENT_TOKEN"]`,
		'-c', `mcp_servers.${serverName}.enabled_tools=["catalog","api_get"]`,
		'-c', `mcp_servers.${serverName}.default_tools_approval_mode="auto"`,
		'-c', `mcp_servers.${serverName}.enabled=true`,
		'-c', `mcp_servers.${serverName}.required=true`,
		'-c', `mcp_servers.${serverName}.startup_timeout_sec=10`,
		'-c', `mcp_servers.${serverName}.tool_timeout_sec=20`
	];
	const execArgs = [
		'exec',
		'--sandbox', 'workspace-write',
		'--approve-for-me',
		'-c', 'sandbox_workspace_write.network_access=true',
		'-C', cwd,
		...mcpArgs
	];
	return sessionId
		? [...execArgs, 'resume', ...modelArgs, sessionId, '--json', prompt]
		: [...execArgs, ...modelArgs, '--json', prompt];
}
