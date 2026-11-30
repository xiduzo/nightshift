import { Refusal } from "@nightshift/refusal";
import type { SecretMove } from "../../../contract";
import type { HostCalls } from "../../calls";
import { NOT_YOUR_OTHER_DEVICE } from "../domain/secret-moves";
import type { OtherDevices } from "./ports";
import type { RelaySecretMove } from "./relay-secret-move";

export type MoveOnDevicePorts = {
	devices: OtherDevices;
	relay(request: RelaySecretMove): Promise<void>;
	calls: Pick<HostCalls, "home" | "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type MoveOnDevice = { deviceId: string; name: string; move: SecretMove };

export const moveOnDevice =
	(ports: MoveOnDevicePorts) =>
	async (request: MoveOnDevice): Promise<void> => {
		const input = {
			deviceId: request.deviceId,
			name: request.name,
			move: request.move,
		};
		const paired = await ports.devices.get(input.deviceId);
		if (paired?.homeHost && paired.ownerId === ports.ownerId) {
			return ports.relay({ personId: ports.ownerId, ...input });
		}
		const home = await ports.calls.home();
		if (!home) throw new Refusal("not-found", NOT_YOUR_OTHER_DEVICE);
		await ports.calls.ask(
			home.hostId,
			(client) => client.secrets.moveOnDevice(input),
			{ deadlineMs: ports.deadlineMs + 10_000 },
		);
	};
