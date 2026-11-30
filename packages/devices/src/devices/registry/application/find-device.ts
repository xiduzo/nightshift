import { type PairedDevice, toPaired } from "../domain/paired-device";
import type { DeviceStore } from "./ports";

export type FindDevicePorts = {
	store: Pick<DeviceStore, "paired">;
	online: ReadonlyMap<string, number>;
};

export type FindDevice = { id: string };

export const findDevice =
	(ports: FindDevicePorts) =>
	async (request: FindDevice): Promise<PairedDevice | null> => {
		const found = await ports.store.paired(request.id);
		return found ? toPaired(found, ports.online) : null;
	};
