import type {
	Caller,
	SecretMove,
	WorkReply,
	WorkRequest,
} from "../../contract";
import type { HostCalls } from "../calls";
import { PERSONAL_DEADLINE_MS } from "../personal";
import { moveForDevice } from "./application/move-for-device";
import { moveOnDevice } from "./application/move-on-device";
import { moveOwnSecret } from "./application/move-own-secret";
import type { MoveWork, OtherDevices, OwnSecrets } from "./application/ports";
import { relaySecretMove } from "./application/relay-secret-move";

const MOVE_DEADLINE_MS = PERSONAL_DEADLINE_MS + 25_000;

export type MovesDeps = {
	calls: HostCalls;
	own: OwnSecrets | undefined;
	ownerId: string;
};

export type RelayDeps = {
	devices: OtherDevices;
	work: MoveWork;
	selfId: string;
	deadlineMs?: number;
};

export type SecretMoves = {
	move(deviceId: string, name: string, move: SecretMove): Promise<void>;
};

export type SecretMovesHost = {
	move(
		caller: Caller,
		input: { deviceId: string; name: string; move: SecretMove },
	): Promise<void>;
};

export type Moves = {
	serve(
		request: WorkRequest,
		via: { hostId: string },
	): AsyncGenerator<WorkReply>;
	relay(deps: RelayDeps): { host: SecretMovesHost; device: SecretMoves };
};

export function wireMoves(deps: MovesDeps): Moves {
	const { calls, own, ownerId } = deps;
	const serve = moveOwnSecret({ calls, own, ownerId });
	return {
		serve: (request, via) => serve({ request, hostId: via.hostId }),
		relay(late) {
			const deadlineMs = late.deadlineMs ?? MOVE_DEADLINE_MS;
			const relay = relaySecretMove({
				devices: late.devices,
				work: late.work,
				deadlineMs,
			});
			const forDevice = moveForDevice({
				relay,
				self: { id: late.selfId, ownerId },
				own,
			});
			const onDevice = moveOnDevice({
				devices: late.devices,
				relay,
				calls,
				ownerId,
				deadlineMs,
			});
			return {
				host: { move: forDevice },
				device: {
					move: (deviceId, name, move) => onDevice({ deviceId, name, move }),
				},
			};
		},
	};
}
