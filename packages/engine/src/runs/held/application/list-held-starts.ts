import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { type HeldStartView, heldStartView } from "../domain/held-start";
import type { HeldStartLog, HostHolds } from "./ports";

export type ListHeldStartsPorts = {
	openSpace: Access["openSpace"];
	log: Pick<HeldStartLog, "open">;
	host: Pick<HostHolds, "hostedElsewhere" | "list">;
};

export const listHeldStarts =
	(ports: ListHeldStartsPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; projectId?: string },
	): Promise<HeldStartView[]> => {
		const { spaceId, projectId } = request;
		await ports.openSpace(actor, { spaceId });
		const here = (await ports.log.open())
			.filter(
				(held) =>
					held.spaceId === spaceId &&
					(projectId === undefined || held.projectId === projectId),
			)
			.map(heldStartView);
		if (!(await ports.host.hostedElsewhere(spaceId))) return here;
		const onHost = await ports.host
			.list({ spaceId, ...(projectId === undefined ? {} : { projectId }) })
			.catch(() => []);
		return [...here, ...onHost].sort(
			(a, b) => a.startAt - b.startAt || a.holdId.localeCompare(b.holdId),
		);
	};
