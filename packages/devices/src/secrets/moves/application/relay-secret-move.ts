import { Refusal } from "@nightshift/refusal";
import type { SecretMove, WorkRequest } from "../../../contract";
import {
	NOT_YOUR_OTHER_DEVICE,
	noAnswerWords,
	offlineWords,
	refusalOf,
} from "../domain/secret-moves";
import type { MoveWork, OtherDevices } from "./ports";

export type RelaySecretMovePorts = {
	devices: OtherDevices;
	work: MoveWork;
	deadlineMs: number;
};

export type RelaySecretMove = {
	personId: string;
	deviceId: string;
	name: string;
	move: SecretMove;
};

export const relaySecretMove =
	(ports: RelaySecretMovePorts) =>
	async (relayed: RelaySecretMove): Promise<void> => {
		const { personId, ...input } = relayed;
		const target = await ports.devices.get(input.deviceId);
		if (
			!target ||
			target.revokedAt !== null ||
			target.ownerId !== personId ||
			target.homeHost === null
		) {
			throw new Refusal("not-found", NOT_YOUR_OTHER_DEVICE);
		}
		if (!(await ports.work.online(target.id, ""))) {
			throw new Refusal("unavailable", offlineWords(target.name, input.move));
		}
		const request: WorkRequest = {
			spaceId: "",
			projectId: "",
			personId,
			runId: null,
			call: { kind: "secret", name: input.name, move: input.move },
		};
		const signal = AbortSignal.timeout(ports.deadlineMs);
		for await (const reply of ports.work.call(target.id, request, signal)) {
			const refusal = refusalOf(reply, target.name, input.move);
			if (refusal === null) return;
			if (refusal !== undefined) throw refusal;
		}
		throw new Refusal("unavailable", noAnswerWords(target.name));
	};
