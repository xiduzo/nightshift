import type { Actor } from "../../../../contract";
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
	const learnings = inMemoryLearnings(sync);
	const { access } = learnings;
	return {
		access,
		questions: inMemoryQuestionSetFile(),
		sync,
		holds: sync.reconciler,
		files: ports.files,
		space: ports.space,
		sources: {
			sourcesIn: (space: SourcesSpace) => {
				const flows = listFillingFlows({ ...ports, access, space, now });
				return {
					syncs: async (
						actor: Actor,
						request: { spaceId: string; projectId: string },
					) => (await flows(actor, request)).syncs,
				};
			},
		} as Pick<Sources, "sourcesIn">,
		learnings,
		now,
		setNow(at: number) {
			clock = at;
		},
	};
}
