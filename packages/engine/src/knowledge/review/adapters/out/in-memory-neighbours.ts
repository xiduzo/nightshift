import { inMemoryAccess } from "../../../../access/adapters/out/in-memory-access";
import { inMemoryLearnings } from "../../../learnings/adapters/out/in-memory-learnings";
import type { Sources, SourcesSpace } from "../../../sources";
import { inMemorySourcesPorts } from "../../../sources/adapters/out/in-memory-neighbours";
import { listFillingFlows } from "../../../sources/application/list-filling-flows";
import { inMemorySync } from "../../../sync/adapters/out/in-memory-sync";
import { inMemoryQuestionSetFile } from "./in-memory-question-set-file";

export function inMemoryReviewPorts() {
	let clock = 1_000;
	const now = () => clock;
	const sync = inMemorySync();
	const ports = inMemorySourcesPorts(sync);
	return {
		access: inMemoryAccess(),
		questions: inMemoryQuestionSetFile(),
		sync,
		holds: sync.reconciler,
		files: ports.files,
		space: ports.space,
		sources: {
			sourcesIn: (space: SourcesSpace) => {
				const flows = listFillingFlows({ ...ports, space, now });
				return {
					syncs: async (projectId: string) =>
						(await flows({ projectId })).syncs,
				};
			},
		} as Pick<Sources, "sourcesIn">,
		learnings: inMemoryLearnings(sync),
		now,
		setNow(at: number) {
			clock = at;
		},
	};
}
