import type { Actor } from "../../contract";
import {
	momentsToCompare,
	type NoteEffects,
	type NoteMoment,
	noteEffects,
	runsByFlow,
} from "../measures";
import type { DashboardFlows, DashboardRuns, EnergyEstimates } from "./ports";

export type ReadNoteEffectsPorts = {
	runs: Pick<DashboardRuns, "list">;
	flows: Pick<DashboardFlows, "revisions">;
	energy: EnergyEstimates;
};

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
			(await ports.runs.list(actor, { spaceId, projectId })).map((run) => ({
				...run,
				energy: ports.energy.of(run.metrics.models),
			})),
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
