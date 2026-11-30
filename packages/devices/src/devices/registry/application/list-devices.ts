import { type PairedDevice, toPaired } from "../domain/paired-device";
import type { DeviceStore } from "./ports";

export type ListDevicesPorts = {
	store: Pick<DeviceStore, "ownedBy">;
	online: ReadonlyMap<string, number>;
};

export type ListDevices = { ownerId: string };

export const listDevices =
	(ports: ListDevicesPorts) =>
	async (request: ListDevices): Promise<PairedDevice[]> =>
		(await ports.store.ownedBy(request.ownerId)).map((row) =>
			toPaired(row, ports.online),
		);
