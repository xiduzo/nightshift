import type { Permissions } from "@nightshift/auth";
import type { Actor } from "../../contract";
import type { SpaceMembers } from "./ports";

export type MayActPorts = {
	members: Pick<SpaceMembers, "may">;
};

export type MayAct = {
	spaceId: string;
	need: Permissions;
};

export const mayAct =
	(ports: MayActPorts) =>
	async (actor: Actor, { spaceId, need }: MayAct): Promise<boolean> => {
		if (!("personId" in actor)) return true;
		return (await ports.members.may(spaceId, actor, need)) === "yes";
	};
