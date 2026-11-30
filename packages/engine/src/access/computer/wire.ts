import { openComputer } from "./application/open-computer";
import type { ComputerOwner } from "./application/ports";

export type ComputerAccess = {
	openComputer: ReturnType<typeof openComputer>;
};

export function wireComputer(owner: ComputerOwner): ComputerAccess {
	return { openComputer: openComputer({ owner }) };
}
