import { Refusal, wordsFor } from "@nightshift/refusal";
import { NIGHT_SHIFT } from "../../../contract";
import { dueHeldStarts, endOf, withStarter } from "../domain/held-start";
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

export const releaseHeldStarts =
	(ports: ReleaseHeldStartsPorts) =>
	async (request: { stopped(): boolean }): Promise<void> => {
		const due = dueHeldStarts(
			await ports.log.open(),
			await ports.place.walkerId(),
			ports.now(),
		);
		for (const held of due) {
			if (request.stopped()) return;
			try {
				const run = held.trigger
					? await ports.scheduled.start(withStarter(held), held.trigger)
					: await ports.runs.start(NIGHT_SHIFT, {
							...withStarter(held),
							spaceId: held.spaceId,
						});
				await ports.log.ended(endOf(held, "time", { runId: run.id }));
			} catch (cause) {
				if (!(cause instanceof Refusal)) {
					console.error(
						`[held-starts] ${held.holdId} did not start a run`,
						cause,
					);
				}
				await ports.log.ended(endOf(held, "time", { error: wordsFor(cause) }));
			}
		}
	};
