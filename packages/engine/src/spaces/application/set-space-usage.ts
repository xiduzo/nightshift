import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../access";
import type { Actor } from "../../contract";
import { USAGE_ON_HOST } from "../domain/policy";
import type { SpacePolicies } from "./ports";

const SPACE_SETTINGS: Permissions = { space: ["settings"] };

export type SetSpaceUsagePorts = {
	access: Pick<Access, "openSpace">;
	spacePolicies: Pick<SpacePolicies, "setUsage">;
};

export type SetSpaceUsage = { spaceId: string; enabled: boolean };

export const setSpaceUsage =
	(ports: SetSpaceUsagePorts) =>
	async (actor: Actor, request: SetSpaceUsage): Promise<void> => {
		await ports.access.openSpace(actor, {
			spaceId: request.spaceId,
			need: SPACE_SETTINGS,
		});
		const changed = await ports.spacePolicies.setUsage(
			request.spaceId,
			request.enabled,
		);
		if (!changed) throw new Refusal("conflict", USAGE_ON_HOST);
	};
