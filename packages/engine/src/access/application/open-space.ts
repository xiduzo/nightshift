import type { Permissions, RoleRefusal } from "@nightshift/auth";
import type { Actor } from "../../contract";
import { SpaceNotFound } from "../domain/refusals";
import type { SpaceMembers } from "./ports";

export type OpenSpacePorts = {
	members: Pick<SpaceMembers, "may">;
	RoleRefusal: typeof RoleRefusal;
};

export type OpenSpace = {
	spaceId: string;
	need?: Permissions;
};

export const openSpace =
	(ports: OpenSpacePorts) =>
	async (actor: Actor, request: OpenSpace): Promise<void> => {
		if (!("personId" in actor)) return;
		const may = await ports.members.may(
			request.spaceId,
			actor,
			request.need ?? {},
		);
		if (may === "not-a-member") throw new SpaceNotFound();
		if (may === "no") throw new ports.RoleRefusal();
	};
