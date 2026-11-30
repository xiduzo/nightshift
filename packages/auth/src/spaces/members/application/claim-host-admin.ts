import { HOST_ADMIN } from "../domain/members";
import type { PersonStore } from "./ports";

export type ClaimHostAdminPorts = {
	personStore: Pick<PersonStore, "hasRole" | "setRole">;
};

export type ClaimHostAdmin = { personId: string };

export const claimHostAdmin =
	(ports: ClaimHostAdminPorts) =>
	async (request: ClaimHostAdmin): Promise<void> => {
		if (await ports.personStore.hasRole(HOST_ADMIN)) return;
		await ports.personStore.setRole(request.personId, HOST_ADMIN);
	};
