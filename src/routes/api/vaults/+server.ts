import { json } from '@sveltejs/kit';
import { listStoredVaults, MAX_VAULT_BYTES, saveVault } from '$lib/server/vault-files';

export function GET() {
	try { return json(listStoredVaults(), { headers: { 'cache-control': 'no-store' } }); }
	catch (cause) { return json({ error: (cause as Error).message }, { status: 409 }); }
}

export async function POST({ request }) {
	try {
		const length = Number(request.headers.get('content-length'));
		if (Number.isFinite(length) && length > MAX_VAULT_BYTES + 1024 * 1024) {
			return json({ error: 'Vault files must be 64 MB or smaller.' }, { status: 413 });
		}
		const form = await request.formData().catch(() => null);
		const file = form?.get('file');
		if (!(file instanceof File)) return json({ error: 'Choose a KDBX file.' }, { status: 400 });
		if (!file.size || file.size > MAX_VAULT_BYTES) return json({ error: 'Vault files must be 64 MB or smaller.' }, { status: 413 });
		const vault = saveVault(file.name, new Uint8Array(await file.arrayBuffer()));
		return json({ vault }, { status: 201, headers: { 'cache-control': 'no-store' } });
	} catch (cause) {
		return json({ error: (cause as Error).message || 'Could not store this KDBX file.' }, { status: 400 });
	}
}
