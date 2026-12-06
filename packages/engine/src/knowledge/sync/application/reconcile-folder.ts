import type { FolderSnapshot } from "../../../folder-snapshot";
import { isKnowledgePath } from "../../files";
import { contentHash, type KnowledgeEntry } from "../domain/entry";
import type { KnowledgeFolderLocks } from "../domain/folder-locks";
import {
	AT_ONCE,
	emptyPlan,
	type FolderFile,
	formatReconcileState,
	IN_STEP_AFTER_MS,
	IN_STEP_BEFORE_MS,
	inTurns,
	type Kept,
	parseReconcileState,
	pathsToSettle,
	type SettleTools,
	settle,
	stateUnchanged,
} from "../domain/merge";
import type {
	ContentArchive,
	FolderChanges,
	KnowledgeDocuments,
	ProjectSpaces,
	ReconcileListener,
	SpaceHosts,
	WorkingCopy,
} from "./ports";

export type ReconcileFolderPorts = {
	copy: WorkingCopy;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: ContentArchive;
	spaces: Pick<ProjectSpaces, "spaceOf">;
	hosts: SpaceHosts;
	listener: ReconcileListener;
	locks: KnowledgeFolderLocks;
	pending: Set<string>;
	changes: FolderChanges;
	seen: Map<string, FolderSnapshot>;
	watchFrom: number;
	deviceId: string;
	localOnlyBytes: number;
};

export type ReconcileFolder = { projectId: string };

export const reconcileFolder =
	(ports: ReconcileFolderPorts) =>
	({ projectId }: ReconcileFolder): Promise<FolderSnapshot | null> =>
		ports.locks.inTurn(ports.copy.folder(projectId), () =>
			reconcileOnce(ports, projectId),
		);

async function folderNow(
	ports: ReconcileFolderPorts,
	projectId: string,
): Promise<{ snapshot: FolderSnapshot; watching: boolean }> {
	const { changes, seen } = ports;
	const kept = seen.get(projectId);
	seen.delete(projectId);
	if (kept && (await changes.unchanged(projectId))) {
		return { snapshot: kept, watching: true };
	}
	const watching = changes.mark(projectId);
	return { snapshot: await ports.copy.scan(projectId), watching };
}

function keepWatching(
	ports: ReconcileFolderPorts,
	projectId: string,
	folder: { snapshot: FolderSnapshot; watching: boolean },
	touched: boolean,
): FolderSnapshot | null {
	const { changes } = ports;
	if (folder.snapshot.files.length < ports.watchFrom) changes.stop(projectId);
	else if (!folder.watching) changes.watch(projectId);
	else if (!touched) ports.seen.set(projectId, folder.snapshot);
	return touched ? null : folder.snapshot;
}

async function reconcileOnce(
	ports: ReconcileFolderPorts,
	projectId: string,
): Promise<FolderSnapshot | null> {
	const { copy, archive, deviceId } = ports;
	const space = await ports.spaces.spaceOf(projectId);
	if (space === null) return null;
	const spaceId: string = space;
	const document = await ports.documents.open(projectId);
	await ports.hosts
		.inStep?.(spaceId, [document.name], { timeoutMs: IN_STEP_BEFORE_MS })
		.catch(() => {});
	await copy.ensure(projectId);

	const state = parseReconcileState(await copy.readState(projectId));
	const saved = new Map<string, Kept>(
		state && !document.isNew() ? Object.entries(state.files) : [],
	);
	const unpushed = new Set(state?.unpushed ?? []);
	let offline = false;
	const ref = (sha256: string) => ({
		kind: "content" as const,
		spaceId,
		sha256,
	});

	async function keep(sha256: string, content: Uint8Array) {
		if (!offline) {
			try {
				await archive.put({ ref: ref(sha256), content });
				unpushed.delete(sha256);
				return;
			} catch {
				offline = true;
			}
		}
		await archive.here.write({ ref: ref(sha256), content });
		unpushed.add(sha256);
	}

	for (const sha256 of [...unpushed]) {
		if (offline) break;
		const content = await archive.here.read(ref(sha256));
		if (content) await keep(sha256, content);
		else unpushed.delete(sha256);
	}

	async function fetch(sha256: string): Promise<Uint8Array | null> {
		if (offline) return archive.here.read(ref(sha256));
		try {
			return await archive.read(ref(sha256));
		} catch {
			offline = true;
			return null;
		}
	}

	const folder = await folderNow(ports, projectId);
	const { snapshot } = folder;
	const local = snapshot.changedSince(saved);
	const entries = document.entries();
	const plan = emptyPlan();

	async function publish(
		path: string,
		file: FolderFile,
		after: number,
	): Promise<Kept | null> {
		const changedAt = Math.max(file.changedAt, after + 1);
		let entry: KnowledgeEntry;
		if (file.size > ports.localOnlyBytes) {
			const sha256 = await snapshot.sha256(path);
			if (sha256 === null) return null;
			entry = { sha256, size: file.size, changedAt, deviceId, local: true };
		} else {
			const content = await copy.read(projectId, path);
			if (content === null) return null;
			const sha256 = contentHash(content);
			await keep(sha256, content);
			entry = { sha256, size: content.length, changedAt, deviceId };
		}
		plan.sets.push([path, entry]);
		return { ...entry, mtimeMs: file.changedAt };
	}

	async function take(path: string, entry: KnowledgeEntry) {
		if (entry.local) return null;
		if (!(await copy.inFolder(projectId, path))) return null;
		const content = await fetch(entry.sha256);
		if (!content) return null;
		const written = await copy.write(projectId, path, content);
		if (!written) return null;
		return { ...entry, size: written.size, mtimeMs: written.mtimeMs };
	}

	const tools: SettleTools = {
		file: (path) => snapshot.file(path) ?? null,
		changedHere: (path) => local.changed.has(path),
		sha256: (path) => snapshot.sha256(path),
		publish,
		inFolder: (path) => copy.inFolder(projectId, path),
	};
	const paths = pathsToSettle(snapshot.files, saved, entries, isKnowledgePath);
	await inTurns(paths, AT_ONCE, (path) =>
		settle(
			path,
			{ was: saved.get(path) ?? null, entry: entries.get(path) ?? null },
			tools,
			plan,
		),
	);
	await inTurns(plan.removals, AT_ONCE, (path) => copy.remove(projectId, path));
	await inTurns(plan.takes, AT_ONCE, async ([path, entry]) => {
		const taken = await take(path, entry);
		if (taken) plan.next.set(path, taken);
		else {
			const was = saved.get(path);
			if (was) plan.next.set(path, was);
		}
	});

	await document.apply({ delete: plan.deletes, set: plan.sets });
	if (!stateUnchanged(state, plan.next, unpushed)) {
		await copy.writeState(
			projectId,
			formatReconcileState({
				files: Object.fromEntries(plan.next),
				unpushed: [...unpushed],
			}),
		);
	}
	if (unpushed.size > 0) ports.pending.add(projectId);
	else ports.pending.delete(projectId);
	await ports.listener.reconciled?.({
		projectId,
		spaceId,
		held: state?.files ?? {},
		listed: document.entries(),
	});
	if (plan.sets.length > 0 || plan.deletes.length > 0) {
		await ports.hosts
			.inStep?.(spaceId, [document.name], { timeoutMs: IN_STEP_AFTER_MS })
			.catch(() => {});
	}
	const touched = plan.removals.length > 0 || plan.takes.length > 0;
	return keepWatching(ports, projectId, folder, touched);
}
