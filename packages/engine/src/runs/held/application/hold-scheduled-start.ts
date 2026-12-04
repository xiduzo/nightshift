import type { StartRunInput } from "../../../contract";
import { type HeldTrigger, waitUntil } from "../domain/held-start";
import { holdOrStart } from "../domain/start-steps";
import type {
	HeldStartLog,
	HoldPlace,
	ScheduledStarts,
	StartHours,
} from "./ports";

export type HoldScheduledStartPorts = {
	log: Pick<HeldStartLog, "held">;
	hours: Pick<StartHours, "pick">;
	scheduled: ScheduledStarts;
	place: Pick<HoldPlace, "walkerId">;
	now(): number;
	newId(): string;
};

export type HoldScheduledStart = {
	spaceId: string;
	input: StartRunInput;
	trigger: HeldTrigger;
	waitMinutes: number;
};

export const holdScheduledStart =
	(ports: HoldScheduledStartPorts) =>
	async (
		request: HoldScheduledStart,
	): Promise<{ runId: string } | { holdId: string }> => {
		const { spaceId, input, trigger, waitMinutes } = request;
		const outcome = await holdOrStart(
			{
				spaceId,
				input,
				trigger,
				at: ports.now(),
				latest: waitUntil(trigger.at, waitMinutes, input.stopAt),
			},
			{
				pick: (from, until) => ports.hours.pick(from, until),
				start: () => ports.scheduled.start(input, trigger),
				walkerId: () => ports.place.walkerId(),
				newId: () => ports.newId(),
				held: (held) => ports.log.held(held),
			},
		);
		return outcome.kind === "run"
			? { runId: outcome.run.id }
			: { holdId: outcome.held.holdId };
	};
