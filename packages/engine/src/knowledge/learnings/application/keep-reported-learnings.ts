import type { AgentEvent } from "@nightshift/agents/types";
import type { LearningScope } from "@nightshift/flows";
import type { LearningStep } from "../domain/waiting";
import type { ProposeLearnings } from "./propose-learnings";

export type KeepReportedLearningsPorts = {
	propose(request: ProposeLearnings): Promise<void>;
};

export type KeepReportedLearnings = {
	events: AsyncIterable<AgentEvent>;
	projectId: string;
	step: LearningStep;
	scope?: LearningScope;
};

export const keepReportedLearnings = (ports: KeepReportedLearningsPorts) =>
	async function* ({
		events,
		projectId,
		step,
		scope,
	}: KeepReportedLearnings): AsyncGenerator<AgentEvent> {
		for await (const event of events) {
			if (event.type === "report" && event.learnings?.length) {
				await ports
					.propose({
						projectId,
						step,
						notes: event.learnings.map((text) => ({
							text,
							...(scope ? { scope } : {}),
						})),
					})
					.catch((error) =>
						console.warn("The learnings of a step were not kept:", error),
					);
			}
			yield event;
		}
	};
