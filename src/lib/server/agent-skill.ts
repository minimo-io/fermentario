import { createHash, randomUUID } from 'node:crypto';
import {
	constants,
	copyFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';

export type SkillProvider = 'opencode' | 'codex';
export type SkillState = 'missing' | 'current' | 'update-available' | 'modified' | 'unknown';

type ManagedSkill = { version: string; sha256: string };
type SkillPaths = { source: string; versionFile: string; target: string; metadata: string };

export class SkillConflictError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'SkillConflictError';
	}
}

export function classifySkillCopy(
	current: ManagedSkill,
	installedHash: string,
	managed: ManagedSkill | null
): { state: SkillState; installedVersion: string | null } {
	if (installedHash === current.sha256) {
		return {
			state: managed && managed.version !== current.version ? 'update-available' : 'current',
			installedVersion: managed?.version ?? current.version
		};
	}
	if (!managed) return { state: 'unknown', installedVersion: null };
	if (installedHash !== managed.sha256) {
		return { state: 'modified', installedVersion: managed.version };
	}
	return { state: 'update-available', installedVersion: managed.version };
}

function paths(provider: SkillProvider): SkillPaths {
	const directory = provider === 'opencode'
		? resolve(homedir(), '.config/opencode/skills/fermentario-api')
		: resolve(homedir(), '.codex/skills/fermentario-api');
	return {
		source: resolve(process.cwd(), '.agents/skills/fermentario-api/SKILL.md'),
		versionFile: resolve(process.cwd(), '.agents/skills/fermentario-api/VERSION'),
		target: resolve(directory, 'SKILL.md'),
		metadata: resolve(directory, '.fermentario-managed.json')
	};
}

function hash(content: string | Buffer): string {
	return createHash('sha256').update(content).digest('hex');
}

function bundled(pathsForSkill: SkillPaths): ManagedSkill {
	if (!existsSync(pathsForSkill.source) || !existsSync(pathsForSkill.versionFile)) {
		throw new Error('The project skill or its version file is missing.');
	}
	const version = readFileSync(pathsForSkill.versionFile, 'utf8').trim();
	if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('The project skill version is invalid.');
	return { version, sha256: hash(readFileSync(pathsForSkill.source)) };
}

function readManaged(path: string): ManagedSkill | null {
	try {
		const value = JSON.parse(readFileSync(path, 'utf8')) as Partial<ManagedSkill>;
		return typeof value.version === 'string' && typeof value.sha256 === 'string'
			? { version: value.version, sha256: value.sha256 }
			: null;
	} catch {
		return null;
	}
}

function isRegularFile(path: string): boolean {
	try {
		return lstatSync(path).isFile();
	} catch {
		return false;
	}
}

export function getSkillStatus(provider: SkillProvider) {
	const skillPaths = paths(provider);
	const current = bundled(skillPaths);
	if (!existsSync(skillPaths.target)) {
		return { state: 'missing' as SkillState, currentVersion: current.version, installedVersion: null };
	}
	if (!isRegularFile(skillPaths.target)) {
		return { state: 'modified' as SkillState, currentVersion: current.version, installedVersion: null };
	}

	const installedHash = hash(readFileSync(skillPaths.target));
	const managed = readManaged(skillPaths.metadata);
	const classified = classifySkillCopy(current, installedHash, managed);
	return {
		state: classified.state,
		currentVersion: current.version,
		installedVersion: classified.installedVersion
	};
}

export function getBundledSkillInstructions(): string {
	const skillPaths = paths('opencode');
	const content = readFileSync(skillPaths.source, 'utf8').trim();
	if (!content || content.length > 30_000) {
		throw new Error('The bundled Fermentario API skill is empty or too large.');
	}
	return content;
}

function writeManaged(path: string, metadata: ManagedSkill): void {
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		writeFileSync(temporary, `${JSON.stringify(metadata)}\n`, { flag: 'wx', mode: 0o600 });
		renameSync(temporary, path);
	} finally {
		try { unlinkSync(temporary); } catch { /* The rename already moved it. */ }
	}
}

export function installSkill(provider: SkillProvider): ManagedSkill {
	const skillPaths = paths(provider);
	const current = bundled(skillPaths);
	if (existsSync(skillPaths.target)) {
		throw new SkillConflictError('A skill file already exists. Fermentario will not replace it.');
	}
	mkdirSync(dirname(skillPaths.target), { recursive: true });
	copyFileSync(skillPaths.source, skillPaths.target, constants.COPYFILE_EXCL);
	try {
		writeManaged(skillPaths.metadata, current);
	} catch (cause) {
		throw new Error(`The skill was copied, but its update record could not be saved: ${(cause as Error).message}`);
	}
	return current;
}

export function updateSkill(provider: SkillProvider): ManagedSkill {
	const skillPaths = paths(provider);
	const current = bundled(skillPaths);
	const state = getSkillStatus(provider);
	if (state.state === 'current') return current;
	if (state.state !== 'update-available') {
		throw new SkillConflictError(
			state.state === 'modified'
				? 'This skill has local edits. Fermentario will not overwrite them.'
				: 'This skill is not managed by Fermentario. Review it before updating.'
		);
	}

	const managed = readManaged(skillPaths.metadata);
	if (hash(readFileSync(skillPaths.target)) === current.sha256) {
		writeManaged(skillPaths.metadata, current);
		return current;
	}
	if (!managed || hash(readFileSync(skillPaths.target)) !== managed.sha256) {
		throw new SkillConflictError('The installed skill changed. Reload its status before updating.');
	}

	const temporary = `${skillPaths.target}.${randomUUID()}.tmp`;
	try {
		writeFileSync(temporary, readFileSync(skillPaths.source), { flag: 'wx', mode: 0o600 });
		if (hash(readFileSync(skillPaths.target)) !== managed.sha256) {
			throw new SkillConflictError('The installed skill changed during the update. No file was replaced.');
		}
		renameSync(temporary, skillPaths.target);
		writeManaged(skillPaths.metadata, current);
		return current;
	} finally {
		try { unlinkSync(temporary); } catch { /* The rename already moved it. */ }
	}
}
