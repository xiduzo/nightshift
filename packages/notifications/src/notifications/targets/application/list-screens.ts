import type { PersonActor } from "@nightshift/engine";
import { type PushTargetView, targetView } from "../domain/push-targets";
import type { listTargets } from "./list-targets";

export type ListScreensPorts = {
	listTargets: ReturnType<typeof listTargets>;
};

export const listScreens =
	(ports: ListScreensPorts) =>
	async (actor: PersonActor): Promise<PushTargetView[]> =>
		(await ports.listTargets({ personId: actor.personId })).map(targetView);
