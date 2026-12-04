import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import { type Actor, NIGHT_SHIFT } from "../../../contract";
import { HELD_START_GONE } from "../domain/held-start";
import { startHeld } from "../domain/start-steps";
import type {
	HeldStartLog,
	HostHolds,
	RunStarts,
	ScheduledStarts,
} from "./ports";

const STARTS_RUNS: Permissions = { run: ["start"] };

export type StartHeldNowPorts = {
	openSpace: Access["openSpace"];
	log: Pick<HeldStartLog, "open" | "ended">;
	runs: RunStarts;
	scheduled: ScheduledStarts;
	host: Pick<HostHolds, "hostedElsewhere" | "startNow">;
};

export const startHeldNow =
	(ports: StartHeldNowPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; holdId: string },
	): Promise<{ runId: string }> => {
		const { spaceId, holdId } = request;
		await ports.openSpace(actor, { spaceId, need: STARTS_RUNS });
		const held = (await ports.log.open()).find(
			(open) => open.holdId === holdId && open.spaceId === spaceId,
		);
		if (!held) {
			if (await ports.host.hostedElsewhere(spaceId)) {
				return ports.host.startNow({ spaceId, holdId });
			}
			throw new Refusal("not-found", HELD_START_GONE);
		}
		const started = await startHeld(held, "person", {
			scheduled: (input, trigger) => ports.scheduled.start(input, trigger),
			run: (input) => ports.runs.start(NIGHT_SHIFT, input),
			ended: (end) => ports.log.ended(end),
		});
		if ("cause" in started) throw started.cause;
		return started;
	};
