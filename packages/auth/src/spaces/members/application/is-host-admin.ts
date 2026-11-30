import { HOST_ADMIN } from "../domain/members";
import type { PersonStore } from "./ports";

export type IsHostAdminPorts = {
	personStore: Pick<PersonStore, "roleOf">;
};

export type IsHostAdmin = { personId: string };

export const isHostAdmin =
	(ports: IsHostAdminPorts) =>
	async (request: IsHostAdmin): Promise<boolean> =>
		(await ports.personStore.roleOf(request.personId)) === HOST_ADMIN;
