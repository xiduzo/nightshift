import type { Access } from "../../access";
import { olderNightShift } from "../../graph";
import type { Walk } from "../walk";
import {
	type ArchiveWalkHandoverDeps,
	archiveWalkHandover,
} from "./adapters/out/archive-walk-handover";
import {
	type PlacementMoveDevicesDeps,
	placementMoveDevices,
} from "./adapters/out/placement-move-devices";
import { arriveRun } from "./application/arrive-run";
import { listMoveTargets } from "./application/list-move-targets";
import { moveRun } from "./application/move-run";

export type MoveDeps = {
	access: Pick<Access, "openRun">;
	walk: Pick<Walk, "facts" | "turns" | "walkers">;
	devices: PlacementMoveDevicesDeps;
	handover: ArchiveWalkHandoverDeps;
	device: { id: string };
};

export type Move = {
	moveRun: ReturnType<typeof moveRun>;
	listMoveTargets: ReturnType<typeof listMoveTargets>;
	arriveRun: ReturnType<typeof arriveRun>;
};

export function wireMove(deps: MoveDeps): Move {
	const { openRun } = deps.access;
	const { facts, turns, walkers } = deps.walk;
	const devices = placementMoveDevices(deps.devices);
	const handover = archiveWalkHandover(deps.handover);
	return {
		moveRun: moveRun({
			openRun,
			facts,
			turns,
			walkers,
			devices,
			handover,
			device: deps.device,
			olderNightShift,
		}),
		listMoveTargets: listMoveTargets({ openRun, devices }),
		arriveRun: arriveRun({ facts, turns, handover }),
	};
}
