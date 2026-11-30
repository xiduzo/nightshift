import type { Access } from "../../access";
import type { Actor } from "../../contract";
import type { AnsweredGate } from "../../read";
import type { GateLists } from "./ports";

export type ListAnsweredGatesPorts = {
	openSpace: Access["openSpace"];
	gates: Pick<GateLists, "answered">;
};

export type ListAnsweredGates = { spaceId: string; since: number };

export const listAnsweredGates =
	(ports: ListAnsweredGatesPorts) =>
	async (actor: Actor, request: ListAnsweredGates): Promise<AnsweredGate[]> => {
		await ports.openSpace(actor, { spaceId: request.spaceId });
		return ports.gates.answered(request.spaceId, request.since);
	};
