import MarkdownIt from 'markdown-it';

/**
 * Rendered-text renderer for agent chat answers. The agent replies in
 * Markdown (lists, code fences, tables, links). Raw HTML stays disabled and
 * links use a strict protocol allowlist, so the parser output is safe for
 * `{@html}` without a Node-only sanitizer. `breaks` keeps a single newline
 * as a line break, which matches how chat text is written.
 */
const markdown = new MarkdownIt({
	html: false,
	linkify: true,
	typographer: false,
	breaks: true
});

markdown.validateLink = (url: string) => {
	const value = url.trim().toLowerCase();
	if (value.startsWith('//')) return false;
	const scheme = /^([a-z][a-z\d+.-]*):/.exec(value)?.[1];
	return !scheme || scheme === 'http' || scheme === 'https' || scheme === 'mailto';
};

// Links leave the chat in a separate tab, like rendered note text.
markdown.renderer.rules.link_open = (tokens, index, options, _env, self) => {
	const token = tokens[index]!;
	token.attrSet('target', '_blank');
	token.attrSet('rel', 'noopener noreferrer');
	token.attrJoin('class', 'note-content-link');
	return self.renderToken(tokens, index, options);
};

export function renderChatMarkdown(source: string): string {
	return markdown.render(source);
}
