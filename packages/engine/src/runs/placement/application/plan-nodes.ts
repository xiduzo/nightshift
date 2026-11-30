import type { StartRunInput } from "../../../contract";
import type { Device } from "../../../device";
import { flowsForRun } from "../../../flows";
import type { ListedProject } from "../../../projects";
import { takenOverSecrets } from "../../../secrets";
import type { PlacedOn, PlanLookups, PlanOf } from "../domain/plan-shapes";
import { planRun } from "../domain/run-plan";
import type { DeviceFit } from "./ports";

export type PlacedDevice = PlacedOn<Device>;

export type PlanDevices = PlanLookups<Device>;

export type PlannedRun = PlanOf<Device>;

export type PlanInput = {
	start: StartRunInput;
	project: ListedProject;
	runId: string;
	scheduled: boolean;
	byPerson: boolean;
	lastRun?: string | null;
};

export type PlanNodesPorts = { fit: DeviceFit };

export function planNodes(ports: PlanNodesPorts) {
	const rules = {
		...ports.fit,
		flowsForRun,
		takenOverSecrets,
	};
	return (
		start: StartRunInput,
		devices: PlanDevices,
		personId: string | null,
		byPerson = true,
	): Promise<PlannedRun> => planRun(start, devices, personId, byPerson, rules);
}
