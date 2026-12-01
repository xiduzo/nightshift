import { inMemorySearch } from "../../../search/adapters/out/in-memory-search";
import { inMemorySync } from "../../../sync/adapters/out/in-memory-sync";
import { countWaitingNotes } from "../../application/count-waiting-notes";
import { fileLearnedNotes } from "../../application/file-learned-notes";
import { keepReportedLearnings } from "../../application/keep-reported-learnings";
import { listProjectLearnings } from "../../application/list-project-learnings";
import { listWaitingLearnings } from "../../application/list-waiting-learnings";
import { proposeLearnings } from "../../application/propose-learnings";
import { inMemoryLearningsPorts } from "./in-memory-neighbours";

export function inMemoryLearnings(
	sync = inMemorySync(),
	search = inMemorySearch(sync),
) {
	const ports = inMemoryLearningsPorts(sync, search);
	const waiting = listWaitingLearnings(ports);
	const ofProjects = listProjectLearnings({ access: ports.access, waiting });
	const count = countWaitingNotes(ports);
	const keepReported = keepReportedLearnings({
		file: fileLearnedNotes({
			...ports,
			mode: async ({ projectId }) =>
				(await ports.documents.open(projectId)).learningMode(),
			propose: proposeLearnings(ports),
		}),
		outsideKnowledge: async () => false,
	});
	const bound = { waiting, ofProjects, count, keepReported };
	return { ...ports, ...bound };
}
