import type { Access } from "../../../access";
import type { Actor, OwnDevice } from "../../../contract";
import { movable, signedOut } from "../domain/move-rules";
import type { MoveDevices } from "./ports";

export type ListMoveTargetsPorts = {
	openRun: Access["openRun"];
	devices: Pick<MoveDevices, "own">;
};

export type ListMoveTargets = { runId: string; spaceId?: string };

export const listMoveTargets =
	(ports: ListMoveTargetsPorts) =>
	async (actor: Actor, request: ListMoveTargets): Promise<OwnDevice[]> => {
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId: request.spaceId,
		});
		if (!("personId" in actor)) throw signedOut();
		return movable(await ports.devices.own(run, actor), run, walkedHere);
	};
