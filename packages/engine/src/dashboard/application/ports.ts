import type { AnswerCost } from "../../assistant";
import type { Actor } from "../../contract";
import type { RunEnergy } from "../../energy";
import type { FlowRevisionItem } from "../../flows";
import type { MoveFacts, RunDetail, RunSummary } from "../../read";
import type { RunPath } from "../routes";

type EnergyMetrics = Pick<RunSummary["metrics"], "models" | "computer">;

/** @filledBy engine/wire */
export type DashboardRuns = {
	list(
		actor: Actor,
		request: { spaceId: string; projectId?: string },
	): Promise<RunSummary[]>;
	finishedBefore(
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			before: { createdAt: number; id: string };
			limit: number;
		},
	): Promise<RunSummary[]>;
	get(
		actor: Actor,
		request: { spaceId: string; runId: string },
	): Promise<RunDetail>;
	paths(
		actor: Actor,
		request: { spaceId: string; runIds: readonly string[] },
	): Promise<ReadonlyMap<string, RunPath<EnergyMetrics>>>;
	moveFacts(
		actor: Actor,
		request: { spaceId: string; runIds: readonly string[] },
	): Promise<ReadonlyMap<string, MoveFacts>>;
};

/** @filledBy engine/wire */
export type DashboardFlows = {
	list(
		actor: Actor,
		request: { spaceId: string; projectId: string },
	): Promise<{ name: string }[]>;
	revisions(
		actor: Actor,
		request: { spaceId: string; projectId: string; name: string },
	): Promise<FlowRevisionItem[]>;
};

/** @filledBy engine/wire */
export type DashboardProjects = {
	list(
		actor: Actor,
		request: { spaceId: string },
	): Promise<{ id: string; name: string }[]>;
};

/** @filledBy engine/wire */
export type AnswerCosts = {
	list(
		actor: Actor,
		request: { spaceId: string; since: number | undefined },
	): Promise<AnswerCost[]>;
};

/** @filledBy engine/wire */
export type EnergyEstimates = {
	of(metrics: EnergyMetrics): RunEnergy | null;
};
