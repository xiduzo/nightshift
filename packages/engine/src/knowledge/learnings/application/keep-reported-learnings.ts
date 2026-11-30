import type { AgentEvent } from "@nightshift/agents/types";
import type { LearningScope } from "@nightshift/flows";
import type { KnowledgeUseEvent } from "../../../contract";
import { isOutsideRead } from "../domain/route";
import type { LearningStep } from "../domain/waiting";
import type { FiledLearnedNotes, FileLearnedNotes } from "./file-learned-notes";

export type KeepReportedLearningsPorts = {
	file(request: FileLearnedNotes): Promise<Pick<FiledLearnedNotes, "changes">>;
	outsideKnowledge(request: { projectId: string }): Promise<boolean>;
};

export type KeepReportedLearnings = {
	events: AsyncIterable<AgentEvent>;
	projectId: string;
	step: LearningStep;
	scope?: LearningScope;
	onChange?: (change: KnowledgeUseEvent["use"]) => void;
};

export const keepReportedLearnings = (ports: KeepReportedLearningsPorts) =>
	async function* ({
		events,
		projectId,
		step,
		scope,
		onChange,
	}: KeepReportedLearnings): AsyncGenerator<AgentEvent> {
		let readOutside = false;
		let facts: Promise<{ outsideKnowledge: boolean }> | undefined;
		for await (const event of events) {
			if (
				!readOutside &&
				(event.type === "tool-start" || event.type === "tool-end")
			) {
				facts ??= ports.outsideKnowledge({ projectId }).then(
					(outsideKnowledge) => ({ outsideKnowledge }),
					() => ({ outsideKnowledge: true }),
				);
				readOutside = isOutsideRead(event, await facts);
			} else {
				readOutside ||= isOutsideRead(event);
			}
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
					.then(({ changes }) => {
						for (const change of changes) onChange?.(change);
					})
					.catch((error) =>
						console.warn("The learnings of a step were not kept:", error),
					);
			}
			yield event;
		}
	};
