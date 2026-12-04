import { Refusal } from "@nightshift/refusal";
import { NIGHT_SHIFT } from "../../../contract";
import { dueHeldStarts } from "../domain/held-start";
import { startHeld } from "../domain/start-steps";
import type {
	HeldStartLog,
	HoldPlace,
	RunStarts,
	ScheduledStarts,
} from "./ports";

export type ReleaseHeldStartsPorts = {
	log: Pick<HeldStartLog, "open" | "ended">;
	runs: RunStarts;
	scheduled: ScheduledStarts;
	place: Pick<HoldPlace, "walkerId">;
	now(): number;
};

export type ReleaseFailure = { holdId: string; cause: unknown };

export const releaseHeldStarts =
	(ports: ReleaseHeldStartsPorts) =>
	async (request: { stopped(): boolean }): Promise<ReleaseFailure[]> => {
		const due = dueHeldStarts(
			await ports.log.open(),
			await ports.place.walkerId(),
			ports.now(),
		);
		const failures: ReleaseFailure[] = [];
		for (const held of due) {
			if (request.stopped()) break;
			const started = await startHeld(held, "time", {
				scheduled: (input, trigger) => ports.scheduled.start(input, trigger),
				run: (input) => ports.runs.start(NIGHT_SHIFT, input),
				ended: (end) => ports.log.ended(end),
			});
			if ("cause" in started && !(started.cause instanceof Refusal)) {
				failures.push({ holdId: held.holdId, cause: started.cause });
			}
		}
		return failures;
	};
