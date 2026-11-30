import type { DeviceCopy } from "../domain/device-copy";
import type { DeviceDocuments } from "./ports";

export type ReadKeptDeviceCopyPorts = {
	documents: Pick<DeviceDocuments<unknown>, "readKept">;
};

export const readKeptDeviceCopy =
	(ports: ReadKeptDeviceCopyPorts) =>
	async (request: { deviceId: string }): Promise<DeviceCopy | null> =>
		(await ports.documents.readKept(request.deviceId))?.copy ?? null;
