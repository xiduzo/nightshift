import { Refusal } from "@nightshift/refusal";
import {
	type DevicePresence,
	REMOVE_ACCESS_FIRST,
} from "../domain/paired-device";
import type { DeviceStore, EngineDeviceRows } from "./ports";

export type ForgetDevicePorts = {
	store: Pick<DeviceStore, "paired" | "forget">;
	engineRows: Pick<EngineDeviceRows, "forget">;
	online: DevicePresence;
};

export type ForgetDevice = { id: string };

export const forgetDevice =
	(ports: ForgetDevicePorts) =>
	async (request: ForgetDevice): Promise<void> => {
		const { id } = request;
		const found = await ports.store.paired(id);
		if (!found) return;
		if (!found.revokedAt) throw new Refusal("conflict", REMOVE_ACCESS_FIRST);
		ports.online.delete(id);
		await ports.store.forget(id, ports.engineRows.forget(id));
	};
