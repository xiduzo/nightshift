import type { ProposedNote } from "@nightshift/flows";
import type { KnowledgeReconciler } from "../../sync";
import type { ProposeLearnings } from "./propose-learnings";

export type ProposeFromRunPorts = {
	holds: Pick<KnowledgeReconciler, "startStep">;
	propose(request: ProposeLearnings): Promise<void>;
};

export type ProposeFromRun = {
	projectId: string;
	runId: string;
	notes: readonly (string | ProposedNote)[];
};

export const proposeFromRun =
	(ports: ProposeFromRunPorts) =>
	async ({ projectId, runId, notes }: ProposeFromRun): Promise<void> => {
		if (notes.length === 0) return;
		const hold = await ports.holds.startStep(projectId);
		try {
			await ports.propose({ projectId, step: { runId }, notes, by: "run" });
		} finally {
			await hold.done();
		}
	};
