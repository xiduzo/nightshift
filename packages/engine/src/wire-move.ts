import type { Database } from "@nightshift/db";
import type { Access } from "./access";
import type { RunWalks } from "./graph";
import type { Peers } from "./peers";
import { type Move, type Walk, wireMove } from "./runs";

export function wireEngineMove(deps: {
	access: Pick<Access, "openRun">;
	walk: Pick<Walk, "facts" | "turns" | "walkers">;
	db: Database;
	peers: {
		runs: Pick<Peers["runs"], "keepWalk" | "archived">;
		placement: Pick<Peers["placement"], "moveTo" | "devicesFor" | "deviceById">;
	};
	walks: Pick<RunWalks, "exportWalk" | "importWalk" | "importTranscript">;
	device: { id: string };
}) {
	const move: Move = wireMove({
		access: deps.access,
		walk: deps.walk,
		devices: deps.peers.placement,
		handover: {
			db: deps.db,
			walkerId: () => deps.walk.facts.walkerId(),
			archive: deps.peers.runs,
			walks: deps.walks,
		},
		device: deps.device,
	});

	return {
		arrive: move.arriveRun,
		moveRun: move.moveRun,
		moveTargets: move.listMoveTargets,
		runs: {
			move: move.moveRun,
			moveTargets: move.listMoveTargets,
		},
	};
}
