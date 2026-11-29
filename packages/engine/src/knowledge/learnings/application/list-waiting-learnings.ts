import { ACCEPTED_LEARNINGS_DIR } from "@nightshift/flows";
import { noteId } from "../../../contract";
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
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: ListedReads["archive"];
	notifications: LearningsNotifications;
	/** Which notes are close to others. Absent: the list has no `nearTo`. */
	closeNotes?: CloseNotes;
};

/** The project, and whether to ask its Host. */
export type ListWaitingLearnings = {
	projectId: string;
	/** The Host is not asked, what is not here has no notes, and no note is compared. */
	onlyHere?: boolean;
};

/**
 * What waits for a person, newest first, with its notes, as the Space's
 * document has it. No reconcile first: a step publishes what it proposed
 * when it ends. A file whose content is neither here nor at the Host now
 * has no notes. Without `onlyHere`, each carries the notes close to it
 * (`nearTo`), from vectors made in the background: the read never waits
 * for a model. When the vectors are ready, the open screens hear of it.
 * A note that proposes a change to a kept note carries the words of that
 * note as this computer has them (`changes`, ADR 48).
 *
 * It checks no role: the `Knowledge` door has no actor yet (E-doors adds it).
 */
export const listWaitingLearnings =
	(ports: ListWaitingLearningsPorts) =>
	async ({
		projectId,
		onlyHere,
	}: ListWaitingLearnings): Promise<WaitingLearning[]> => {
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

/** The notes kept in the project, of every scope, as the search compares them: `id` is the file under its folder. */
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

/** Puts on each change the words of the kept note it names. No change: no read. */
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

/** Lets the open screens of the project's Space read what waits again. */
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
