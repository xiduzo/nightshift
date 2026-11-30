import type { FlowSources, Schedule } from "@nightshift/flows";
import type { Actor } from "./actor";

export type OffersPort = {
	schedulesWithOffers(
		project: { id: string; flows(): Promise<FlowSources> },
		spaceId: string,
		actor: Actor,
		schedules: readonly Schedule[],
	): Promise<Schedule[]>;
};
