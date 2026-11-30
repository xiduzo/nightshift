import { NO_SELF_ROW, NO_SELF_SPACE } from "../domain/paired-device";
import type { DeviceStore, EngineDeviceRows, PersonalSpaces } from "./ports";

export type AdoptSelfDevicePorts = {
	store: Pick<DeviceStore, "self" | "adopt">;
	spaces: PersonalSpaces;
	engineRows: Pick<EngineDeviceRows, "adopt">;
};

export type AdoptSelfDevice = { deviceId: string; lastSeq?: number };

export const adoptSelfDevice =
	(ports: AdoptSelfDevicePorts) =>
	async (request: AdoptSelfDevice): Promise<void> => {
		const { deviceId } = request;
		const lastSeq = request.lastSeq ?? 0;
		const row = await ports.store.self();
		if (!row) throw new Error(NO_SELF_ROW);
		const from = row.id;
		if (from === deviceId) return;
		const spaceId = row.ownerId ? await ports.spaces.idOf(row.ownerId) : null;
		if (lastSeq > 0 && spaceId === null) throw new Error(NO_SELF_SPACE);
		const engine = ports.engineRows.adopt({
			from,
			to: deviceId,
			lastSeq,
			joined:
				lastSeq > 0 && spaceId !== null && row.ownerId
					? {
							type: "DeviceJoined",
							spaceId,
							payload: {
								deviceId,
								name: row.name,
								platform: row.platform,
								ownerId: row.ownerId,
								home: true,
							},
						}
					: null,
		});
		await ports.store.adopt({ row, to: deviceId, engine });
	};
