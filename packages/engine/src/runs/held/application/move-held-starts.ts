import { movedStart } from "../domain/held-start";
import type { HeldStartLog, HoldPlace, StartHours } from "./ports";

export type MoveHeldStartsPorts = {
	log: Pick<HeldStartLog, "open" | "moved">;
	hours: Pick<StartHours, "pick">;
	place: Pick<HoldPlace, "walkerId">;
	now(): number;
};

export const moveHeldStarts =
	(ports: MoveHeldStartsPorts) =>
	async (request: { stopped(): boolean }): Promise<void> => {
		const walkerId = await ports.place.walkerId();
		for (const held of await ports.log.open()) {
			if (request.stopped()) break;
			const now = ports.now();
			const waits =
				held.walkerId === walkerId && now < held.startAt && now < held.latest;
			if (!waits) continue;
			const move = movedStart(held, await ports.hours.pick(now, held.latest));
			if (move) await ports.log.moved({ ...move, projectId: held.projectId });
		}
	};
