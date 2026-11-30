import type { Actor } from "../../contract";
import {
	type FlowChanges,
	lastDays,
	MOVE_RUNS,
	type NightRange,
	type NoteMoment,
	nextMoves,
	notesOfFlow,
	ownEndedRuns,
	summarizeChanges,
} from "../measures";
import type { DashboardFlows, DashboardRuns } from "./ports";

export type ReadFlowChangesPorts = {
	runs: DashboardRuns;
	flows: Pick<DashboardFlows, "revisions">;
};

export const readFlowChanges =
	(ports: ReadFlowChangesPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			name: string;
			nights: NightRange;
			now: number;
			timeZone: string;
			notes: readonly NoteMoment[];
		},
	): Promise<FlowChanges> => {
		const { spaceId, projectId, name, nights, now, timeZone } = request;
		const [all, revisions] = await Promise.all([
			ports.runs.list(actor, { spaceId, projectId }),
			(async () =>
				ports.flows.revisions(actor, { spaceId, projectId, name }))().catch(
				() => [],
			),
		]);
		const runs = ownEndedRuns(name, all);
		const start = lastDays(nights, now, timeZone)[0] ?? now;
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
			nights,
			notes: notesOfFlow(name, runs, revisions, request.notes),
			moves: nextMoves(details),
			read: details.length,
		});
	};
