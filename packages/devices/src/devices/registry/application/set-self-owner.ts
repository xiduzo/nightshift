import { NO_SELF_ROW } from "../domain/paired-device";
import type { DeviceStore } from "./ports";

export type SetSelfOwnerPorts = {
	store: Pick<DeviceStore, "selfId" | "setOwner">;
};

export type SetSelfOwner = { personId: string };

export const setSelfOwner =
	(ports: SetSelfOwnerPorts) =>
	async (request: SetSelfOwner): Promise<void> => {
		const id = await ports.store.selfId();
		if (id === null) throw new Error(NO_SELF_ROW);
		await ports.store.setOwner(id, request.personId);
	};
