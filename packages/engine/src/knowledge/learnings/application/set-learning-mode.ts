import type { Permissions } from "@nightshift/auth";
import {
	ACCEPTED_LEARNINGS_DIR,
	type LearningMode,
	learningPathIn,
	learningScopeAt,
	type ProposedNote,
	parseLearningNotes,
	proposedLearningOf,
} from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeDocuments, KnowledgeReconciler } from "../../sync";
import type { LearningFolder } from "./ports";
import type { ProposeLearnings } from "./propose-learnings";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

const TRIAL_DIR = (
	learningPathIn(`${ACCEPTED_LEARNINGS_DIR}/a.md`, "accepted", "trial") ?? ""
).slice(0, -"/a.md".length);

export type SetLearningModePorts = {
	access: Pick<Access, "openSpace">;
	documents: Pick<KnowledgeDocuments, "open">;
	folder: Pick<LearningFolder, "paths" | "text" | "remove">;
	holds: Pick<KnowledgeReconciler, "startStep">;
	propose(request: ProposeLearnings): Promise<void>;
};

export type SetLearningMode = {
	spaceId: string;
	projectId: string;
	mode: LearningMode;
};

async function stopTrials(
	ports: Pick<SetLearningModePorts, "folder" | "holds" | "propose">,
	projectId: string,
): Promise<void> {
	const hold = await ports.holds.startStep(projectId);
	try {
		const paths = await ports.folder.paths(projectId, TRIAL_DIR);
		for (const path of paths.sort()) {
			const kept = learningPathIn(path, "trial", "accepted");
			const scope = kept === null ? null : learningScopeAt(kept);
			const step = proposedLearningOf(path.slice(path.lastIndexOf("/") + 1));
			const text = await ports.folder.text(projectId, path);
			if (scope === null || step === null || text === null) continue;
			const { runId, stepId } = step;
			await ports.propose({
				projectId,
				step: { runId, ...(stepId === null ? {} : { stepId }) },
				notes: parseLearningNotes(text).map(
					(note): ProposedNote => ({
						text: note.text,
						...(scope.kind === "project" ? {} : { scope }),
						...(note.change ? { change: note.change } : {}),
						waits: "mode-changed",
					}),
				),
				by: stepId === null ? "run" : "agents",
			});
			await ports.folder.remove(projectId, path);
		}
	} finally {
		await hold.done();
	}
}

export const setLearningMode =
	(ports: SetLearningModePorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, mode }: SetLearningMode,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		const document = await ports.documents.open(projectId);
		const before = document.learningMode();
		await document.setLearningMode(mode);
		if (before === "auto" && mode !== "auto")
			await stopTrials(ports, projectId);
	};
