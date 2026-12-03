import type { FlowNode } from "@nightshift/flows";
import type { OwnDevice, Placement, StartRunInput } from "../../../contract";
import type { Device } from "../../../device";
import type { RunRow, RunState } from "../../../log";
import type { RunSummary } from "../../../read";
import type { PlanInput, PlannedRun } from "../..";
import type { HourFact } from "../domain/hour-fact";
import type { NewRun } from "./start-run-here";

export type RunPlanner = {
	plan(input: Omit<PlanInput, "lastRun">): Promise<PlannedRun>;
	misfit(nodes: readonly FlowNode[], device: Device): Promise<string | null>;
	placements(
		spaceId: string,
		personId: string,
		projectId: string,
	): Promise<Placement[]>;
	devicesFor(
		spaceId: string,
		personId: string,
		projectId: string,
		ownOnly?: boolean,
	): Promise<OwnDevice[]>;
	lastRunDevice(projectId: string): Promise<string | null>;
};

export type SpaceKeeper = {
	hostedElsewhere(spaceId: string): Promise<boolean>;
	reachable(spaceId: string): Promise<boolean>;
	hostOf(spaceId: string): Promise<string | null>;
};

export type HostStarts = {
	start(input: StartRunInput & { spaceId: string }): Promise<{ runId: string }>;
	arrived(run: {
		runId: string;
		spaceId: string;
		projectId: string;
	}): Promise<RunSummary | null>;
};

export type NewRuns = {
	started(run: NewRun): Promise<RunRow>;
	pinned(runId: string): Promise<{
		run: Pick<RunRow, "projectId" | "spaceId">;
		state: RunState;
	} | null>;
};

export type Starters = {
	gitAuthor(personId: string): Promise<{ name: string; email: string } | null>;
	summary(
		run: RunRow,
		device: { id: string; name: string },
	): Promise<RunSummary>;
};

/** @filledBy engine/wire */
export type HourFacts = {
	at(instant: number): Promise<HourFact | null>;
};
