import type { OwnDevice, PersonActor, Placement } from "../../../contract";
import type { Capabilities, Device } from "../../../device";
import type { PlacedRun } from "../../../log";
import type { PlanRules } from "../domain/plan-shapes";
import type { PlanInput, PlannedRun } from "./plan-nodes";

/** @filledBy devices */
export type PlacementPort = {
	plan(input: PlanInput): Promise<PlannedRun>;
	deviceById(id: string, run: PlacedRun, name?: string): Device;
	moveTo(
		run: PlacedRun,
		actor: PersonActor,
		to: string,
	): Promise<{ id: string; name: string } | null>;
	devicesFor(
		spaceId: string,
		personId: string,
		projectId: string,
		ownOnly?: boolean,
	): Promise<OwnDevice[]>;
	placements(
		spaceId: string,
		personId: string,
		projectId: string,
	): Promise<Placement[]>;
};

/** @filledBy engine/wire */
export type DeviceFit = Pick<
	PlanRules<Device, Capabilities>,
	| "capabilitiesFor"
	| "unfit"
	| "works"
	| "profilesOn"
	| "addressesOn"
	| "addressKey"
>;
