import {
	formatLearnings,
	PROPOSED_LEARNINGS_DIR,
	type ProposedNote,
	proposedLearningFileName,
} from "@nightshift/flows";
import type { LearningStep } from "../domain/waiting";
import type { LearningFolder } from "./ports";

export type ProposeLearningsPorts = {
	folder: Pick<LearningFolder, "has" | "append">;
};

export type ProposeLearnings = {
	projectId: string;
	step: LearningStep;
	notes: readonly (string | ProposedNote)[];
	by?: "agents" | "run";
};

export const proposeLearnings =
	(ports: ProposeLearningsPorts) =>
	async ({
		projectId,
		step,
		notes,
		by = "agents",
	}: ProposeLearnings): Promise<void> => {
		const path = `${PROPOSED_LEARNINGS_DIR}/${proposedLearningFileName(step)}`;
		const isNew = !(await ports.folder.has(projectId, path));
		const text = formatLearnings(notes, { runId: step.runId, isNew, by });
		if (text === "") return;
		await ports.folder.append(projectId, path, text);
	};
