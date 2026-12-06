import { json } from '@sveltejs/kit';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';

// Only public IPv4 addresses are used. The checked address is pinned to the
// connection, so DNS rebinding cannot redirect the request into the LAN.
function publicAddress(ip: string): boolean {
	if (isIP(ip) !== 4) return false;
	const [a, b, c] = ip.split('.').map(Number);
	return !(a === 0 || a === 10 || a === 127 || a! >= 224 ||
		(a === 100 && b! >= 64 && b! <= 127) ||
		(a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) ||
		(a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
		(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
		(a === 203 && b === 0 && c === 113));
}

async function fetchPage(url: URL, redirects = 0): Promise<{ html: string; url: URL }> {
	if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || redirects > 3) throw new Error('URL not allowed');
	const addresses = await Promise.race([
		lookup(url.hostname, { all: true, family: 4 }),
		new Promise<never>((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), 6000))
	]);
	if (!addresses.length || addresses.some((a) => !publicAddress(a.address))) throw new Error('Address not allowed');
	const address = addresses[0]!.address;
	return new Promise((resolve, reject) => {
		const client = url.protocol === 'https:' ? https : http;
		const req = client.get(url, { family: 4, lookup: (_host, _opts, cb) => cb(null, address, 4), headers: { 'user-agent': 'Fermentario/1.0', accept: 'text/html', 'accept-encoding': 'identity' }, signal: AbortSignal.timeout(6000) }, (res) => {
			if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
				res.resume();
				try { void fetchPage(new URL(res.headers.location, url), redirects + 1).then(resolve, reject); }
				catch (error) { reject(error); }
				return;
			}
			if (res.statusCode !== 200 || !String(res.headers['content-type'] ?? '').toLowerCase().includes('text/html')) {
				res.resume(); reject(new Error('Page unavailable')); return;
			}
			let size = 0;
			const chunks: Buffer[] = [];
			res.on('data', (chunk: Buffer) => {
				size += chunk.length;
				if (size > 512 * 1024) { req.destroy(new Error('Page too large')); return; }
				chunks.push(chunk);
			});
			res.on('end', () => resolve({ html: Buffer.concat(chunks).toString('utf8'), url }));
			res.on('error', reject);
		});
		req.on('error', reject);
	});
}

function decode(value: string): string {
	return value.replace(/&#(x[\da-f]+|\d+);|&(amp|quot|apos|lt|gt|nbsp);/gi, (match, num: string, named: string) => {
		if (num) {
			const n = num[0]?.toLowerCase() === 'x' ? parseInt(num.slice(1), 16) : parseInt(num, 10);
			return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
		}
		return ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' } as Record<string, string>)[named.toLowerCase()] ?? match;
	}).trim();
}

export async function POST({ request }) {
	const body = await request.json().catch(() => null);
	try {
		const initial = new URL(String(body?.url ?? ''));
		const { html, url } = await fetchPage(initial);
		const meta = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => {
			const attrs: Record<string, string> = {};
			for (const a of m[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
				attrs[a[1]!.toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
			return attrs;
		});
		const find = (name: string) => meta.find((m) => (m.name ?? m.property ?? '').toLowerCase() === name)?.content ?? '';
		const title = decode(find('og:title') || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').slice(0, 500);
		const description = decode(find('description') || find('og:description')).slice(0, 2000);
		const link = [...html.matchAll(/<link\b[^>]*>/gi)].find((m) => /\brel\s*=\s*["'][^"']*\b(?:shortcut\s+)?icon\b/i.test(m[0]))?.[0];
		const href = link?.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
		let favicon = '';
		try {
			const icon = new URL(decode(href?.[1] ?? href?.[2] ?? '/favicon.ico'), url);
			// Avoid loading a third party or LAN icon in the browser.
			if (icon.origin === url.origin) favicon = icon.href;
		} catch { /* no icon */ }
		return json({ title, description, favicon });
	} catch {
		return json({ error: 'Could not load page details. You can still save the URL.' }, { status: 422 });
	}
}
