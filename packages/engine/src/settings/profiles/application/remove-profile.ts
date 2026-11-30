import type { ComputerAccess } from "../../../access";
import type { Actor } from "../../../contract";
import type { SavedProfiles } from "./ports";

export type RemoveProfilePorts = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	saved: Pick<SavedProfiles, "remove">;
};

export const removeProfile =
	(ports: RemoveProfilePorts) =>
	async (actor: Actor, request: { id: string }): Promise<void> => {
		ports.computerAccess.openComputer(actor);
		await ports.saved.remove(request.id);
	};
