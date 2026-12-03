import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { endOf, HELD_START_GONE } from "../domain/held-start";
import type { HeldStartLog, HostHolds } from "./ports";

const STARTS_RUNS: Permissions = { run: ["start"] };

export type CancelHeldStartPorts = {
	openSpace: Access["openSpace"];
	log: Pick<HeldStartLog, "open" | "ended">;
	host: Pick<HostHolds, "hostedElsewhere" | "cancel">;
};

export const cancelHeldStart =
	(ports: CancelHeldStartPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; holdId: string },
	): Promise<void> => {
		const { spaceId, holdId } = request;
		await ports.openSpace(actor, { spaceId, need: STARTS_RUNS });
		const held = (await ports.log.open()).find(
			(open) => open.holdId === holdId && open.spaceId === spaceId,
		);
		if (!held) {
			if (await ports.host.hostedElsewhere(spaceId)) {
				return ports.host.cancel({ spaceId, holdId });
			}
			throw new Refusal("not-found", HELD_START_GONE);
		}
		await ports.log.ended(endOf(held, "cancelled", null));
	};
