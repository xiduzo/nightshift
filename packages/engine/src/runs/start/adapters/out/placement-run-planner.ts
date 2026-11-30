import type { Database } from "@nightshift/db";
import { capabilitiesFor, refusalOf } from "../../../../graph";
import { lastRunDevice } from "../../../../log";
import type { PlacementPort } from "../../..";
import type { RunPlanner } from "../../application/ports";

export type PlacementRunPlannerDeps = {
	db: Database;
	devices: Pick<PlacementPort, "plan" | "placements" | "devicesFor">;
};

export function placementRunPlanner(deps: PlacementRunPlannerDeps): RunPlanner {
	const { db, devices } = deps;
	return {
		plan: async (input) =>
			devices.plan({
				...input,
				lastRun: await lastRunDevice(db, input.project.id),
			}),
		misfit: async (nodes, device) =>
			refusalOf(nodes, await capabilitiesFor(nodes, device)),
		placements: (spaceId, personId, projectId) =>
			devices.placements(spaceId, personId, projectId),
		devicesFor: (spaceId, personId, projectId, ownOnly) =>
			devices.devicesFor(spaceId, personId, projectId, ownOnly),
		lastRunDevice: (projectId) => lastRunDevice(db, projectId),
	};
}
