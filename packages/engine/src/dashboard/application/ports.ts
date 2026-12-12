import type { AnswerCost } from "../../assistant";
import type { Actor } from "../../contract";
import type { RunEnergy } from "../../energy";
import type { FlowRevisionItem } from "../../flows";
import type { MoveFacts, RunDetail, RunSummary } from "../../read";

/** @filledBy engine/wire */
export type DashboardRuns = {
	list(
		actor: Actor,
		request: { spaceId: string; projectId?: string },
	): Promise<RunSummary[]>;
	get(
		actor: Actor,
		request: { spaceId: string; runId: string },
	): Promise<RunDetail>;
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
	of(
		metrics: Pick<RunSummary["metrics"], "models" | "computer">,
	): RunEnergy | null;
};
