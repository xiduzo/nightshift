import type { KnowledgeFolderLocks } from "../domain/folder-locks";
import { formatReconcileState, parseReconcileState } from "../domain/merge";
import type { ContentArchive, KnowledgeDocuments, WorkingCopy } from "./ports";

export type MoveProjectKnowledgePorts = {
	copy: Pick<
		WorkingCopy,
		"folder" | "readState" | "writeState" | "exists" | "move"
	>;
	documents: Pick<KnowledgeDocuments, "open" | "remove">;
	archive: Pick<ContentArchive, "here">;
	locks: Pick<KnowledgeFolderLocks, "inTurn">;
	pending: Set<string>;
};

export type MoveProjectKnowledge = {
	from: { spaceId: string; projectId: string };
	to: { spaceId: string; projectId: string };
};

export const moveProjectKnowledge =
	(ports: MoveProjectKnowledgePorts) =>
	(project: MoveProjectKnowledge): Promise<void> => {
		const fromRoot = ports.copy.folder(project.from.projectId);
		const toRoot = ports.copy.folder(project.to.projectId);
		return ports.locks.inTurn(fromRoot, () =>
			fromRoot === toRoot
				? moveOnce(ports, project)
				: ports.locks.inTurn(toRoot, () => moveOnce(ports, project)),
		);
	};

async function moveOnce(
	ports: MoveProjectKnowledgePorts,
	{ from, to }: MoveProjectKnowledge,
): Promise<void> {
	const { copy, archive } = ports;
	const renamed = from.projectId !== to.projectId;
	const state = parseReconcileState(await copy.readState(from.projectId));
	const document = await ports.documents.open(from.projectId);
	const unpushed = new Set(state?.unpushed ?? []);
	for (const entry of document.entries().values()) {
		if (!entry.local) unpushed.add(entry.sha256);
	}
	if (from.spaceId !== to.spaceId) {
		for (const sha256 of [...unpushed]) {
			const content = await archive.here
				.read({ kind: "content", spaceId: from.spaceId, sha256 })
				.catch(() => null);
			if (!content) {
				unpushed.delete(sha256);
				continue;
			}
			await archive.here.write({
				ref: { kind: "content", spaceId: to.spaceId, sha256 },
				content,
			});
		}
	}
	const hasFolder = await copy.exists(from.projectId);
	if (!renamed) {
		if (!hasFolder && unpushed.size === 0) return;
		await copy.writeState(
			to.projectId,
			formatReconcileState({
				files: state?.files ?? {},
				unpushed: [...unpushed],
			}),
		);
		ports.pending.add(to.projectId);
		return;
	}
	if (hasFolder) await copy.move(from.projectId, to.projectId);
	await ports.documents.remove(from.projectId);
	if (!hasFolder && unpushed.size === 0) return;
	const before = parseReconcileState(await copy.readState(to.projectId));
	await copy.writeState(
		to.projectId,
		formatReconcileState({
			files: {},
			unpushed: [...new Set([...(before?.unpushed ?? []), ...unpushed])],
		}),
	);
	ports.pending.add(to.projectId);
}
