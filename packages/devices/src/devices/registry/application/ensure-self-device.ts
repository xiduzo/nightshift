import {
	type SelfDevice,
	type SelfDeviceHost,
	selfDeviceHost,
} from "../domain/self-device-host";
import type { DeviceStore, ThisComputer } from "./ports";

export type EnsureSelfDevicePorts = {
	store: Pick<DeviceStore, "self" | "setFacts" | "addSelf">;
	computer: ThisComputer;
	newId: () => string;
};

export type EnsureSelfDevice = { host?: SelfDeviceHost; dev?: boolean };

export const ensureSelfDevice = (ports: EnsureSelfDevicePorts) => {
	const { store, computer } = ports;
	async function ensure(host: SelfDeviceHost): Promise<SelfDevice> {
		const row = await store.self();
		if (row) {
			if (row.name !== "" && host.stale?.(row.name)) {
				await store.setFacts(row.id, { name: host.name });
				return ensure(host);
			}
			if (row.name !== "" && row.platform !== "") {
				return { id: row.id, name: row.name };
			}
			const filled = {
				name: row.name || host.name,
				platform: row.platform || host.platform,
			};
			await store.setFacts(row.id, filled);
			return { id: row.id, name: filled.name };
		}
		await store.addSelf({
			id: ports.newId(),
			name: host.name,
			platform: host.platform,
		});
		return ensure(host);
	}
	return async (request: EnsureSelfDevice = {}): Promise<SelfDevice> =>
		ensure(
			request.host ??
				selfDeviceHost({
					env: computer.env(),
					hostName: computer.hostName(),
					container: computer.inContainer(),
					platform: computer.platform(),
					dev: request.dev,
				}),
		);
};
