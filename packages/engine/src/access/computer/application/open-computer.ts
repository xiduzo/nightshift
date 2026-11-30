import type { Actor } from "../../../contract";
import { NotComputerOwner } from "../domain/refusals";
import type { ComputerOwner } from "./ports";

export type OpenComputerPorts = { owner: ComputerOwner };

export const openComputer =
	(ports: OpenComputerPorts) =>
	(actor: Actor): void => {
		if ("personId" in actor && actor.personId !== ports.owner.id()) {
			throw new NotComputerOwner();
		}
	};
