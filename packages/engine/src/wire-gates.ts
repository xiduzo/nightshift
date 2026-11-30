import type { Database } from "@nightshift/db";
import type { Access } from "./access";
import type { ArtifactStore } from "./artifacts";
import { wireGates } from "./gates";
import type { Views, Walk } from "./runs";

export function wireEngineGates(deps: {
	db: Database;
	access: Pick<Access, "openRun" | "openSpace">;
	walk: Pick<Walk, "facts" | "turns" | "walkers">;
	artifacts: Pick<ArtifactStore, "saveAnswer">;
	views: { reads: Pick<Views["reads"], "listGates" | "listAnsweredGates"> };
	now(): number;
}) {
	const { reads } = deps.views;
	const cases = wireGates({
		access: deps.access,
		walk: deps.walk,
		members: { db: deps.db },
		gates: {
			open: (spaceId) => reads.listGates(spaceId),
			answered: (spaceId, since) => reads.listAnsweredGates(spaceId, since),
		},
		files: {
			save: async (answer) => {
				await deps.artifacts.saveAnswer(answer);
			},
		},
		now: deps.now,
	});

	return {
		answer: cases.answerGate,
		forSpace: {
			listOpenGates: cases.listOpenGates,
			listAnsweredGates: cases.listAnsweredGates,
		},
		cases: {
			answer: cases.answerGate,
			inbox: cases.listInbox,
			answeredInbox: cases.listAnsweredInbox,
		},
	};
}
