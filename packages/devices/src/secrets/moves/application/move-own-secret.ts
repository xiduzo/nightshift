import { Refusal, wordsFor } from "@nightshift/refusal";
import type { WorkReply, WorkRequest } from "../../../contract";
import type { HostCalls } from "../../calls";
import {
	CANNOT_MOVE,
	moveHere,
	ONLY_FOR_OWNER,
	ONLY_FROM_HOME,
} from "../domain/secret-moves";
import type { OwnSecrets } from "./ports";

export type MoveOwnSecretPorts = {
	calls: Pick<HostCalls, "home">;
	own: OwnSecrets | undefined;
	ownerId: string;
};

export type MoveOwnSecret = { request: WorkRequest; hostId: string };

export const moveOwnSecret = (ports: MoveOwnSecretPorts) =>
	async function* (served: MoveOwnSecret): AsyncGenerator<WorkReply> {
		const { request } = served;
		const { call } = request;
		try {
			if (call.kind !== "secret") throw new Refusal("forbidden", CANNOT_MOVE);
			const home = await ports.calls.home();
			if (!home || home.hostId !== served.hostId) {
				throw new Refusal("forbidden", ONLY_FROM_HOME);
			}
			if (request.personId !== home.personId) {
				throw new Refusal("forbidden", ONLY_FOR_OWNER);
			}
			if (!ports.own) throw new Refusal("unavailable", CANNOT_MOVE);
			await moveHere(ports.own, ports.ownerId, call.name, call.move);
			yield { kind: "result", value: null };
		} catch (error) {
			if (!(error instanceof Refusal)) {
				console.error("[secrets] a secret was not moved:", error);
			}
			yield { kind: "error", message: wordsFor(error) };
		}
	};
