import { lastDays } from "@nightshift/time";
import type { Actor } from "../../contract";
import {
	type DayRange,
	type FlowChanges,
	MOVE_RUNS,
	type NoteMoment,
	nextMoves,
	notesOfFlow,
	ownEndedRuns,
	summarizeChanges,
} from "../measures";
import type { DashboardFlows, DashboardRuns, EnergyEstimates } from "./ports";

export type ReadFlowChangesPorts = {
	runs: DashboardRuns;
	flows: Pick<DashboardFlows, "revisions">;
	energy: EnergyEstimates;
};

export const readFlowChanges =
	(ports: ReadFlowChangesPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			name: string;
			range: DayRange;
			now: number;
			timeZone: string;
			notes: readonly NoteMoment[];
		},
	): Promise<FlowChanges> => {
		const { spaceId, projectId, name, range, now, timeZone } = request;
		const [all, revisions] = await Promise.all([
			ports.runs.list(actor, { spaceId, projectId }),
			(async () =>
				ports.flows.revisions(actor, { spaceId, projectId, name }))().catch(
				() => [],
			),
		]);
		const runs = ownEndedRuns(
			name,
			all.map((run) => ({
				...run,
				energy: ports.energy.of(run.metrics),
			})),
		);
		const start = lastDays(range, now, timeZone)[0] ?? now;
		const recent = runs
			.filter((run) => run.createdAt >= start)
			.slice(-MOVE_RUNS);
		const details = (
			await Promise.allSettled(
				recent.map((run) => ports.runs.get(actor, { spaceId, runId: run.id })),
			)
		).flatMap((result) =>
			result.status === "fulfilled" ? [result.value] : [],
		);
		return summarizeChanges(runs, revisions, {
			now,
			timeZone,
			range,
			notes: notesOfFlow(name, runs, revisions, request.notes),
			moves: nextMoves(details),
			read: details.length,
		});
	};
