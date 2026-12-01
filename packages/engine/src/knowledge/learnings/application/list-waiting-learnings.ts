import { ACCEPTED_LEARNINGS_DIR } from "@nightshift/flows";
import type { Access } from "../../../access";
import { type Actor, noteId } from "../../../contract";
import { filedNotes } from "../../kept";
import type { CloseNotes } from "../../search";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import { type ListedReads, listedLearnings } from "../domain/proposed";
import {
	byNewest,
	type KeptNote,
	type WaitingLearning,
	withNearTo,
} from "../domain/waiting";
import type { LearningsNotifications } from "./ports";

export type ListWaitingLearningsPorts = {
	access: Pick<Access, "openSpace">;
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: ListedReads["archive"];
	notifications: LearningsNotifications;
	closeNotes?: CloseNotes;
};

export type ListWaitingLearnings = {
	spaceId: string;
	projectId: string;
	onlyHere?: boolean;
};

export const listWaitingLearnings =
	(ports: ListWaitingLearningsPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, onlyHere }: ListWaitingLearnings,
	): Promise<WaitingLearning[]> => {
		await ports.access.openSpace(actor, { spaceId });
		const listed = (
			await listedLearnings(
				ports,
				projectId,
				onlyHere !== undefined ? { onlyHere } : {},
			)
		)
			.map((learning) => ({ ...learning, notes: learning.notes ?? [] }))
			.sort(byNewest);
		const learnings = await withChangedNotes(ports, projectId, listed);
		if (onlyHere) return learnings;
		const { closeNotes } = ports;
		const waiting = learnings.flatMap(({ id, notes }) =>
			notes.map((text) => ({ id, text, kept: false })),
		);
		if (!closeNotes || waiting.length === 0) return learnings;
		const close = await closeNotes.among(projectId, {
			notes: async () => [...waiting, ...(await keptNotes(ports, projectId))],
			onPrepared: () => void tellScreens(ports, projectId),
		});
		return close ? withNearTo(learnings, close) : learnings;
	};

async function keptNotes(
	ports: Pick<ListWaitingLearningsPorts, "status" | "documents" | "archive">,
	projectId: string,
): Promise<KeptNote[]> {
	const prefix = `${ACCEPTED_LEARNINGS_DIR}/`;
	return (await filedNotes(ports, projectId, "accepted")).map(
		({ file, scope, note }) => ({
			id: file.slice(prefix.length),
			text: note.text,
			kept: true,
			scope,
		}),
	);
}

async function withChangedNotes(
	ports: Pick<ListWaitingLearningsPorts, "status" | "documents" | "archive">,
	projectId: string,
	learnings: WaitingLearning[],
): Promise<WaitingLearning[]> {
	if (!learnings.some(({ changes }) => changes.some((change) => change))) {
		return learnings;
	}
	const kept = new Map(
		(await filedNotes(ports, projectId, "accepted")).map(({ note }) => [
			noteId(note.text),
			note.text,
		]),
	);
	return learnings.map((learning) => ({
		...learning,
		changes: learning.changes.map(
			(change) => change && { ...change, note: kept.get(change.id) ?? null },
		),
	}));
}

async function tellScreens(
	ports: Pick<ListWaitingLearningsPorts, "status" | "notifications">,
	projectId: string,
): Promise<void> {
	const spaceId = await ports.status.spaceOf(projectId);
	if (spaceId === null) return;
	await ports.notifications
		.learningsChanged(spaceId, projectId)
		.catch((error: unknown) => {
			console.warn("The screens were not told of the learnings:", error);
		});
}
