import { Refusal } from "@nightshift/refusal";
import type { Caller, SecretMove } from "../../../contract";
import {
	CANNOT_MOVE,
	moveHere,
	NOT_HOME_FOR_MOVES,
	NOT_YOUR_OTHER_DEVICE,
} from "../domain/secret-moves";
import type { OwnSecrets } from "./ports";
import type { RelaySecretMove } from "./relay-secret-move";

export type MoveForDevicePorts = {
	relay(request: RelaySecretMove): Promise<void>;
	self: { id: string; ownerId: string };
	own: OwnSecrets | undefined;
};

export type MoveForDevice = {
	deviceId: string;
	name: string;
	move: SecretMove;
};

export const moveForDevice =
	(ports: MoveForDevicePorts) =>
	async (caller: Caller, request: MoveForDevice): Promise<void> => {
		if (caller.device.homeHost === null) {
			throw new Refusal("forbidden", NOT_HOME_FOR_MOVES);
		}
		const { self } = ports;
		if (request.deviceId !== self.id) {
			return ports.relay({ personId: caller.personId, ...request });
		}
		if (self.ownerId !== caller.personId) {
			throw new Refusal("not-found", NOT_YOUR_OTHER_DEVICE);
		}
		if (!ports.own) throw new Refusal("unavailable", CANNOT_MOVE);
		await moveHere(ports.own, self.ownerId, request.name, request.move);
	};
