import { Refusal } from "@nightshift/refusal";
import type { OwnDevice } from "../../../../contract";
import type { MoveDevices } from "../../application/ports";

export type KeptDevice = OwnDevice & {
	personId: string;
	flowVersion?: number;
	testRuns?: boolean;
};

export function inMemoryMoveDevices() {
	const devices = new Map<string, KeptDevice>();

	const twin = {
		asked: [] as { runId: string; personId: string; deviceId: string }[],
		add(device: KeptDevice) {
			devices.set(device.deviceId, device);
		},
		offline(deviceId: string) {
			const device = devices.get(deviceId);
			if (device) devices.set(deviceId, { ...device, online: false });
		},

		async target(
			run: Parameters<MoveDevices["target"]>[0],
			person: Parameters<MoveDevices["target"]>[1],
			deviceId: string,
		) {
			twin.asked.push({ runId: run.id, personId: person.personId, deviceId });
			const device = devices.get(deviceId);
			if (!device || device.personId !== person.personId || device.thisDevice) {
				return null;
			}
			if (!device.online) {
				throw new Refusal(
					"unavailable",
					`${device.name} is offline. Move the run when it is online.`,
				);
			}
			return { id: device.deviceId, name: device.name };
		},
		async capabilities(target: { id: string; name: string }) {
			const device = devices.get(target.id);
			return {
				flowVersion: device?.flowVersion ?? 0,
				testRuns: device?.testRuns === true,
			};
		},
		async own(
			_run: Parameters<MoveDevices["own"]>[0],
			person: Parameters<MoveDevices["own"]>[1],
		): Promise<OwnDevice[]> {
			return [...devices.values()]
				.filter((d) => d.personId === person.personId || d.offers !== undefined)
				.map(({ personId: _, flowVersion: __, testRuns: ___, ...d }) => d);
		},
	};
	return twin satisfies MoveDevices;
}

export type InMemoryMoveDevices = ReturnType<typeof inMemoryMoveDevices>;
