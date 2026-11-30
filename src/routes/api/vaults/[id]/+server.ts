import { json } from '@sveltejs/kit';
import { deleteVault, readVault, saveVault, MAX_VAULT_BYTES } from '$lib/server/vault-files';

export function GET({ params }) {
	try {
		const vault = readVault(params.id);
		if (!vault) return json({ error: 'Vault not found.' }, { status: 404 });
		const bytes = vault.bytes.buffer.slice(vault.bytes.byteOffset, vault.bytes.byteOffset + vault.bytes.byteLength) as ArrayBuffer;
		return new Response(bytes, {
			headers: {
				'content-type': 'application/octet-stream',
				'content-disposition': 'attachment',
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff',
				'x-vault-name': encodeURIComponent(vault.name)
			}
		});
	} catch (cause) { return json({ error: (cause as Error).message }, { status: 409 }); }
}

export async function PUT({ params, request }) {
	try {
		const length = Number(request.headers.get('content-length'));
		if (Number.isFinite(length) && length > MAX_VAULT_BYTES + 1024 * 1024) {
			return json({ error: 'Vault files must be 64 MB or smaller.' }, { status: 413 });
		}
		const form = await request.formData().catch(() => null);
		const file = form?.get('file');
		if (!(file instanceof File)) return json({ error: 'Choose a KDBX file.' }, { status: 400 });
		if (!file.size || file.size > MAX_VAULT_BYTES) return json({ error: 'Vault files must be 64 MB or smaller.' }, { status: 413 });
		const old = readVault(params.id);
		if (!old) return json({ error: 'Vault not found.' }, { status: 404 });
		const vault = saveVault(old.name, new Uint8Array(await file.arrayBuffer()), params.id);
		return json({ vault }, { headers: { 'cache-control': 'no-store' } });
	} catch (cause) { return json({ error: (cause as Error).message || 'Could not replace this KDBX file.' }, { status: 400 }); }
}

export function DELETE({ params }) {
	try { return deleteVault(params.id) ? json({ ok: true }) : json({ error: 'Vault not found.' }, { status: 404 }); }
	catch (cause) { return json({ error: (cause as Error).message }, { status: 409 }); }
}
