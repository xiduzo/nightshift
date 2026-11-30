import type { DeviceStore } from "./ports";

export type ListDeviceNamesPorts = { store: Pick<DeviceStore, "names"> };

export type ListDeviceNames = { ids: readonly string[] };

export const listDeviceNames =
	(ports: ListDeviceNamesPorts) =>
	async (request: ListDeviceNames): Promise<Map<string, string>> => {
		if (request.ids.length === 0) return new Map();
		return ports.store.names(request.ids);
	};
