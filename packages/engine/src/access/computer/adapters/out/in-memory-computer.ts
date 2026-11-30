import {
	type Actor,
	NIGHT_SHIFT,
	type PersonActor,
} from "../../../../contract";
import { openComputer } from "../../application/open-computer";
import type { ComputerOwner } from "../../application/ports";
import { NotComputerOwner } from "../../domain/refusals";

export const COMPUTER_OWNER: PersonActor = {
	personId: "the-owner-of-this-computer",
	door: "session",
};

export function inMemoryComputer(
	owner: ComputerOwner = { id: () => COMPUTER_OWNER.personId },
) {
	return {
		openComputer: openComputer({ owner }),

		async whoMay(
			act: (actor: PersonActor) => unknown,
			effects: () => unknown = () => null,
		) {
			const ask = async (actor: Actor) => {
				const before = JSON.stringify(effects());
				try {
					await act(actor as PersonActor);
				} catch (error) {
					if (error instanceof NotComputerOwner) {
						return JSON.stringify(effects()) === before ? "no" : "too-late";
					}
				}
				return "yes";
			};
			return {
				another: await ask({ personId: "another-person", door: "session" }),
				owner: await ask(COMPUTER_OWNER),
				nightShift: await ask(NIGHT_SHIFT),
			};
		},
	};
}

export const ONLY_THE_OWNER = {
	another: "no",
	owner: "yes",
	nightShift: "yes",
};
