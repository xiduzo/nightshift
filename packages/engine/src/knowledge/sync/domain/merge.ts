import type { KnowledgeEntry } from "./entry";

export const IN_STEP_BEFORE_MS = 3_000;
export const IN_STEP_AFTER_MS = 10_000;
export const AT_ONCE = 8;
export const WATCH_FROM_FILES = 5_000;

export type FolderFile = { path: string; size: number; changedAt: number };

export type Kept = KnowledgeEntry & { mtimeMs: number };

export type ReconcileState = {
	files: Record<string, Kept>;
	unpushed: string[];
};

export function parseReconcileState(
	text: string | null,
): ReconcileState | null {
	if (text === null) return null;
	try {
		const parsed = JSON.parse(text) as Partial<ReconcileState>;
		if (typeof parsed.files !== "object" || parsed.files === null) return null;
		return {
			files: parsed.files,
			unpushed: Array.isArray(parsed.unpushed) ? parsed.unpushed : [],
		};
	} catch {
		return null;
	}
}

export function formatReconcileState(state: ReconcileState): string {
	return JSON.stringify(state);
}

export function stateUnchanged(
	state: ReconcileState | null,
	next: ReadonlyMap<string, Kept>,
	unpushed: ReadonlySet<string>,
): boolean {
	if (state === null) return false;
	const before = new Set(state.unpushed);
	if (before.size !== unpushed.size) return false;
	for (const sha256 of unpushed) if (!before.has(sha256)) return false;
	if (Object.keys(state.files).length !== next.size) return false;
	for (const [path, kept] of next) {
		if (!Object.hasOwn(state.files, path)) return false;
		if (!sameKept(state.files[path] as Kept, kept)) return false;
	}
	return true;
}

function sameKept(a: Kept, b: Kept): boolean {
	return (
		a.sha256 === b.sha256 &&
		a.size === b.size &&
		a.changedAt === b.changedAt &&
		a.deviceId === b.deviceId &&
		a.local === b.local &&
		a.mtimeMs === b.mtimeMs
	);
}

export type KnowledgeReconciled = {
	projectId: string;
	spaceId: string;
	held: Readonly<Record<string, { sha256: string }>>;
	listed: ReadonlyMap<string, { sha256: string }>;
};

export type ReconcilePlan = {
	next: Map<string, Kept>;
	sets: [string, KnowledgeEntry][];
	deletes: string[];
	removals: string[];
	takes: [string, KnowledgeEntry][];
};

export function emptyPlan(): ReconcilePlan {
	return { next: new Map(), sets: [], deletes: [], removals: [], takes: [] };
}

export function pathsToSettle(
	files: readonly FolderFile[],
	saved: ReadonlyMap<string, Kept>,
	entries: ReadonlyMap<string, KnowledgeEntry>,
	counts: (path: string) => boolean,
): string[] {
	return [
		...new Set([
			...files.map((file) => file.path),
			...saved.keys(),
			...entries.keys(),
		]),
	]
		.filter(counts)
		.sort();
}

export type SettleTools = {
	file(path: string): FolderFile | null;
	changedHere(path: string): boolean;
	sha256(path: string): Promise<string | null>;
	publish(path: string, file: FolderFile, after: number): Promise<Kept | null>;
	inFolder(path: string): Promise<boolean>;
};

export async function settle(
	path: string,
	facts: { was: Kept | null; entry: KnowledgeEntry | null },
	tools: SettleTools,
	plan: ReconcilePlan,
): Promise<void> {
	const { was, entry } = facts;
	const file = tools.file(path);
	const keep = () => {
		if (was) plan.next.set(path, was);
	};

	let localChanged = file !== null || was !== null;
	if (file && was) {
		if (!tools.changedHere(path)) {
			localChanged = false;
		} else {
			const sha256 = await tools.sha256(path);
			if (sha256 === null) return keep();
			localChanged = sha256 !== was.sha256;
		}
	}
	const remoteChanged = entry
		? was === null || entry.sha256 !== was.sha256
		: was !== null;
	const after = Math.max(was?.changedAt ?? 0, entry?.changedAt ?? 0);

	if (!localChanged && !remoteChanged) {
		if (file && entry)
			plan.next.set(path, { ...entry, mtimeMs: file.changedAt });
		return;
	}
	if (localChanged && !remoteChanged) {
		if (file) {
			const kept = await tools.publish(path, file, after);
			if (kept) plan.next.set(path, kept);
			else keep();
		} else if (entry) {
			plan.deletes.push(path);
		}
		return;
	}
	if (!localChanged) {
		if (!entry) {
			if (file && (await tools.inFolder(path))) plan.removals.push(path);
			return;
		}
		if (was && file && entry.changedAt < was.changedAt) {
			const { mtimeMs: _time, ...earlier } = was;
			plan.sets.push([path, earlier]);
			plan.next.set(path, { ...was, mtimeMs: file.changedAt });
			return;
		}
		plan.takes.push([path, entry]);
		return;
	}
	if (file && entry) {
		const sha256 = await tools.sha256(path);
		if (sha256 === null) return keep();
		if (sha256 === entry.sha256) {
			plan.next.set(path, { ...entry, mtimeMs: file.changedAt });
			return;
		}
	}
	const localWins =
		file !== null && (entry === null || file.changedAt > entry.changedAt);
	if (file && localWins) {
		const kept = await tools.publish(path, file, after);
		if (kept) plan.next.set(path, kept);
		else keep();
		return;
	}
	if (entry) plan.takes.push([path, entry]);
}

export function reconcileQuietly<T>(
	reconcile: (projectId: string) => Promise<T>,
	projectId: string,
): Promise<T | null> {
	return reconcile(projectId).catch((error) => {
		console.warn("The knowledge was not brought in step:", error);
		return null;
	});
}

export async function inTurns<T>(
	items: readonly T[],
	limit: number,
	each: (item: T) => Promise<void>,
): Promise<void> {
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const item = items[next++] as T;
			await each(item);
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, worker),
	);
}
