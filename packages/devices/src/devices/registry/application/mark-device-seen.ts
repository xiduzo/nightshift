import { type DevicePresence, spaceOfOwner } from "../domain/paired-device";
import type { DeviceFacts, DeviceStore, PersonalSpaces } from "./ports";

export type MarkDeviceSeenPorts = {
	store: Pick<DeviceStore, "markSeen">;
	facts: DeviceFacts;
	spaces: PersonalSpaces;
	online: DevicePresence;
	now: () => number;
};

export type MarkDeviceSeen = { id: string };

export const markDeviceSeen =
	(ports: MarkDeviceSeenPorts) =>
	async (request: MarkDeviceSeen): Promise<void> => {
		const { id } = request;
		const { online } = ports;
		const at = ports.now();
		const wasOnline = online.has(id);
		online.set(id, at);
		const updated = await ports.store.markSeen(id, at);
		if (!updated) {
			online.delete(id);
			return;
		}
		if (wasOnline) return;
		await ports.facts.log({
			type: "DeviceOnline",
			payload: { deviceId: updated.id },
			spaceId: await spaceOfOwner(ports.spaces.idOf, updated.ownerId),
		});
	};
