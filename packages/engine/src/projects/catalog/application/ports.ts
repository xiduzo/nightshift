import type { Relay } from "../../../contract";
import type { RunStatus } from "../../../run-status";

/** @filledBy devices/relay */
export type HostRelay = Pick<
	Relay,
	"addClone" | "addProject" | "addWithoutFolder"
>;

/** @filledBy engine/wire */
export type ProjectRuns = {
	runIds(projectId: string): Promise<string[]>;
	isActive(runId: string): boolean;
	status(runId: string): Promise<RunStatus>;
};
