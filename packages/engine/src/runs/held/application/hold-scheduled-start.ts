import type { StartRunInput } from "../../../contract";
import {
	type HeldStart,
	type HeldTrigger,
	heldInputOf,
} from "../domain/held-start";
import type {
	HeldStartLog,
	HoldPlace,
	ScheduledStarts,
	StartHours,
} from "./ports";

export type HoldScheduledStartPorts = {
	log: Pick<HeldStartLog, "held">;
	hours: StartHours;
	scheduled: ScheduledStarts;
	place: Pick<HoldPlace, "walkerId">;
	now(): number;
	newId(): string;
};

export type HoldScheduledStart = {
	spaceId: string;
	input: StartRunInput;
	trigger: HeldTrigger;
	latest: number;
};

export const holdScheduledStart =
	(ports: HoldScheduledStartPorts) =>
	async (
		request: HoldScheduledStart,
	): Promise<{ runId: string } | { holdId: string }> => {
		const { spaceId, input, trigger, latest } = request;
		const at = ports.now();
		const pick = latest > at ? await ports.hours.pick(at, latest) : null;
		if (!pick || pick.now) {
			const run = await ports.scheduled.start(input, trigger);
			return { runId: run.id };
		}
		const held: HeldStart = {
			holdId: ports.newId(),
			spaceId,
			projectId: input.projectId,
			walkerId: await ports.place.walkerId(),
			...heldInputOf(input),
			trigger,
			at,
			startAt: pick.at,
			latest,
			share: pick.share,
		};
		await ports.log.held(held);
		return { holdId: held.holdId };
	};
