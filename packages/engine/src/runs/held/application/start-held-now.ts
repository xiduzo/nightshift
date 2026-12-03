import type { Permissions } from "@nightshift/auth";
import { Refusal, wordsFor } from "@nightshift/refusal";
import type { Access } from "../../../access";
import { type Actor, NIGHT_SHIFT } from "../../../contract";
import { endOf, HELD_START_GONE, withStarter } from "../domain/held-start";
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
		try {
			const run = held.trigger
				? await ports.scheduled.start(withStarter(held), held.trigger)
				: await ports.runs.start(NIGHT_SHIFT, {
						...withStarter(held),
						spaceId,
					});
			await ports.log.ended(endOf(held, "person", { runId: run.id }));
			return { runId: run.id };
		} catch (cause) {
			await ports.log.ended(endOf(held, "person", { error: wordsFor(cause) }));
			throw cause;
		}
	};
