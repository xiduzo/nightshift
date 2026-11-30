import { secretNameSchema } from "@nightshift/flows";
import type { Actor } from "../../../contract";
import {
	movedValue,
	removeIn,
	type SecretScope,
	saveIn,
	valueIn,
} from "../../scopes";
import type { ScopePorts } from "./save-secret";

export type MoveSecret = { name: string; to: SecretScope };

export const moveSecret =
	(ports: ScopePorts) =>
	async (actor: Actor, { name, to }: MoveSecret): Promise<void> => {
		ports.computerAccess.openComputer(actor);
		secretNameSchema.parse(name);
		const from: SecretScope = to === "personal" ? "computer" : "personal";
		const value = movedValue(await valueIn(ports, from, name), from, name);
		await saveIn(ports, to, name, value);
		await removeIn(ports, from, name);
	};
