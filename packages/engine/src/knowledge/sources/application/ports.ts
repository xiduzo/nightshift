import type { Flow, FlowIssue, Schedule } from "@nightshift/flows";
import type { FlowMap } from "../domain/source-flows";
import type { SourceRun } from "../domain/syncs";

/** @filledBy engine/wire */
export type SourcesSpace<Run extends SourceRun = SourceRun> = {
	flows: {
		map(projectId: string): Promise<FlowMap>;
		save(projectId: string, name: string, flow: Flow): Promise<FlowIssue[]>;
		remove(projectId: string, name: string): Promise<void>;
	};
	listSchedules(projectId: string): Promise<{ schedules: readonly unknown[] }>;
	saveSchedules(
		projectId: string,
		schedules: readonly Schedule[],
		timeZone?: string,
	): Promise<unknown>;
	listRuns(input: { projectId: string; limit: number }): Promise<Run[]>;
	startRun(input: {
		projectId: string;
		flowName: string;
		startedBy: string;
	}): Promise<Run>;
	listDevices(projectId: string): Promise<{ deviceId: string; name: string }[]>;
};

export type Wait = {
	wait(ms: number): Promise<void>;
};
