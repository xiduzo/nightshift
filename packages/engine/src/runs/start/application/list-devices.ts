import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import { type Actor, type OwnDevice, personOf } from "../../../contract";
import type { RunPlanner } from "./ports";

export type ListDevicesPorts = {
	openSpace: Access["openSpace"];
	planner: Pick<RunPlanner, "devicesFor">;
};

export type ListDevices = {
	spaceId: string;
	projectId: string;
	ownOnly?: boolean;
};

export const listDevices =
	(ports: ListDevicesPorts) =>
	async (actor: Actor, request: ListDevices): Promise<OwnDevice[]> => {
		const { spaceId, projectId, ownOnly } = request;
		const personId = personOf(actor);
		if (personId === null) {
			throw new Refusal("signed-out", "Sign in to see your devices.");
		}
		await ports.openSpace(actor, { spaceId });
		return ports.planner.devicesFor(spaceId, personId, projectId, ownOnly);
	};
