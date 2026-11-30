import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import { type Actor, type Placement, personOf } from "../../../contract";
import { markDefault } from "../domain/start-place";
import type { RunPlanner } from "./ports";

export type ListPlacementsPorts = {
	openSpace: Access["openSpace"];
	planner: Pick<RunPlanner, "placements" | "lastRunDevice">;
};

export type ListPlacements = { spaceId: string; projectId: string };

export const listPlacements =
	(ports: ListPlacementsPorts) =>
	async (actor: Actor, request: ListPlacements): Promise<Placement[]> => {
		const { spaceId, projectId } = request;
		const personId = personOf(actor);
		if (personId === null) {
			throw new Refusal("signed-out", "Sign in to start a run.");
		}
		await ports.openSpace(actor, { spaceId });
		const last = await ports.planner.lastRunDevice(projectId);
		return markDefault(
			await ports.planner.placements(spaceId, personId, projectId),
			last,
		);
	};
