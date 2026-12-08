import routeDefinitions from './agent-api-routes.json' with { type: 'json' };

function routePattern(path) {
	const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`^${escaped.replace('\\{id\\}', '[A-Za-z0-9_-]{1,100}')}$`);
}

export function matchAgentApiRead(path, query) {
	if (typeof path !== 'string' || !path.startsWith('/api/') || path.includes('?') || path.includes('#')) {
		return null;
	}
	if (!query || typeof query !== 'object' || Array.isArray(query)) return null;
	const route = routeDefinitions.find((entry) => routePattern(entry.path).test(path));
	if (!route) return null;
	for (const [key, value] of Object.entries(query)) {
		if (!route.query.includes(key) || typeof value !== 'string' || value.length > 500) return null;
	}
	return route;
}

export function agentApiCatalog() {
	return routeDefinitions;
}
