import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { type HeldStartView, heldStartView } from "../domain/held-start";
import type { HeldStartLog } from "./ports";

export type ListHeldStartsPorts = {
	openSpace: Access["openSpace"];
	log: Pick<HeldStartLog, "open">;
};

export const listHeldStarts =
	(ports: ListHeldStartsPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; projectId?: string },
	): Promise<HeldStartView[]> => {
		const { spaceId, projectId } = request;
		await ports.openSpace(actor, { spaceId });
		return (await ports.log.open())
			.filter(
				(held) =>
					held.spaceId === spaceId &&
					(projectId === undefined || held.projectId === projectId),
			)
			.map(heldStartView);
	};
