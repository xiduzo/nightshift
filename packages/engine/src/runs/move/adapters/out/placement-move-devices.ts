import { placedRun } from "../../../../log";
import type { PlacementPort } from "../../..";
import type { MoveDevices } from "../../application/ports";

export type PlacementMoveDevicesDeps = Pick<
	PlacementPort,
	"moveTo" | "deviceById" | "devicesFor"
>;

export function placementMoveDevices(
	placement: PlacementMoveDevicesDeps,
): MoveDevices {
	return {
		target: (run, person, deviceId) =>
			placement.moveTo(placedRun(run), person, deviceId),
		async capabilities(target, run) {
			const has = await placement
				.deviceById(target.id, placedRun(run), target.name)
				.capabilities();
			return {
				flowVersion: has.flowVersion,
				testRuns: has.testRuns === true,
			};
		},
		own: (run, person) =>
			placement.devicesFor(run.spaceId, person.personId, run.projectId),
	};
}
