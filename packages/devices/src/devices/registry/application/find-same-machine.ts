import { type PairedDevice, toPaired } from "../domain/paired-device";
import type { DeviceStore } from "./ports";

export type FindSameMachinePorts = {
	store: Pick<DeviceStore, "sameMachine">;
	online: ReadonlyMap<string, number>;
};

export type FindSameMachine = {
	ownerId: string;
	machine: string;
	exceptId: string;
};

export const findSameMachine =
	(ports: FindSameMachinePorts) =>
	async (request: FindSameMachine): Promise<PairedDevice | null> => {
		const found = await ports.store.sameMachine(
			request.ownerId,
			request.machine,
			request.exceptId,
		);
		return found ? toPaired(found, ports.online) : null;
	};
