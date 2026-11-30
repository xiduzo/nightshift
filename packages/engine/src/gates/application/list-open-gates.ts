import type { Access } from "../../access";
import type { Actor } from "../../contract";
import type { OpenGate } from "../../read";
import type { GateLists } from "./ports";

export type ListOpenGatesPorts = {
	openSpace: Access["openSpace"];
	gates: Pick<GateLists, "open">;
};

export type ListOpenGates = { spaceId: string };

export const listOpenGates =
	(ports: ListOpenGatesPorts) =>
	async (actor: Actor, request: ListOpenGates): Promise<OpenGate[]> => {
		await ports.openSpace(actor, { spaceId: request.spaceId });
		return ports.gates.open(request.spaceId);
	};
