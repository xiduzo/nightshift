import type { AgentEvent } from "@nightshift/agents/types";
import type { LearningScope } from "@nightshift/flows";
import { isOutsideRead } from "../domain/route";
import type { LearningStep } from "../domain/waiting";
import type { FileLearnedNotes } from "./file-learned-notes";

export type KeepReportedLearningsPorts = {
	file(request: FileLearnedNotes): Promise<unknown>;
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
		let readOutside = false;
		for await (const event of events) {
			readOutside ||= isOutsideRead(event);
			if (event.type === "report" && event.learnings?.length) {
				await ports
					.file({
						projectId,
						step,
						notes: event.learnings.map((text) => ({
							text,
							...(scope ? { scope } : {}),
						})),
						by: "agents",
						readOutside,
					})
					.catch((error) =>
						console.warn("The learnings of a step were not kept:", error),
					);
			}
			yield event;
		}
	};
