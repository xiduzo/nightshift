import type { Actor } from "../../../contract";
import { removeIn, type SecretScope } from "../../scopes";
import type { ScopePorts } from "./save-secret";

export type RemoveSecret = { name: string; scope?: SecretScope };

export const removeSecret =
	(ports: ScopePorts) =>
	async (
		actor: Actor,
		{ name, scope = "computer" }: RemoveSecret,
	): Promise<void> => {
		ports.computerAccess.openComputer(actor);
		await removeIn(ports, scope, name);
	};
