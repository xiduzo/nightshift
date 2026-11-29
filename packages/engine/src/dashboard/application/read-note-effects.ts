import type { Actor } from "../../contract";
import {
	momentsToCompare,
	type NoteEffects,
	type NoteMoment,
	noteEffects,
	runsByFlow,
} from "../measures";
import type { DashboardFlows, DashboardRuns } from "./ports";

export type ReadNoteEffectsPorts = {
	runs: Pick<DashboardRuns, "list">;
	flows: Pick<DashboardFlows, "revisions">;
};

/**
 * Whether the kept notes of a project helped (ADR 49). `moments`: the
 * first run of each flow that got each note (`Knowledge.noteMoments`).
 * For each note and flow: the flow's own ended runs from that run on,
 * against the 10 runs before it, with the numbers of a change of the flow.
 * Each says whether a person also changed the flow in that time. A note
 * has at most 3 flows, the flow with the most runs first. A flow without
 * revisions (a removed one) has no changes.
 */
export const readNoteEffects =
	(ports: ReadNoteEffectsPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			moments: readonly NoteMoment[];
		},
	): Promise<NoteEffects> => {
		const { spaceId, projectId } = request;
		if (request.moments.length === 0) return {};
		const runsOf = runsByFlow(
			await ports.runs.list(actor, { spaceId, projectId }),
		);
		const moments = momentsToCompare(request.moments, runsOf);
		const flows = [...new Set(moments.map((moment) => moment.flow))];
		const revisions = new Map(
			await Promise.all(
				flows.map(
					async (name) =>
						[
							name,
							await (async () =>
								ports.flows.revisions(actor, {
									spaceId,
									projectId,
									name,
								}))().catch(() => []),
						] as const,
				),
			),
		);
		return noteEffects(moments, runsOf, revisions);
	};
