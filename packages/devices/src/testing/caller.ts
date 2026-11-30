import {
	type DeviceKeyAccess,
	ROLE_REFUSAL,
	type Role,
	roleAllows,
} from "@nightshift/auth";
import { ORPCError } from "@orpc/server";
import type { Caller } from "../contract";
import type { Devices } from "../devices/host";

export type CallerFacts = {
	roles?: Record<string, Role>;
	device?: Partial<Caller["device"]>;
};

export function callerOf(
	key: DeviceKeyAccess,
	facts: CallerFacts = {},
): Caller {
	const roles = facts.roles ?? {};
	const role = async (spaceId: string) => roles[spaceId] ?? null;
	return {
		...key,
		device: {
			name: key.deviceId,
			homeHost: null,
			...facts.device,
		},
		spaces: async () => Object.keys(roles),
		roleIn: role,
		member: async (spaceId) => (await role(spaceId)) !== null,
		async may(spaceId, need, words = ROLE_REFUSAL.message) {
			const found = await role(spaceId);
			if (!found || !roleAllows(found, need)) {
				throw new ORPCError("FORBIDDEN", { message: words });
			}
		},
	};
}

export function admitEvery(
	facts: CallerFacts | ((key: DeviceKeyAccess) => CallerFacts) = {},
): Devices["admit"] {
	return async (key) => {
		if (!key) {
			throw new ORPCError("UNAUTHORIZED", {
				message: "This device has no access here. Pair it again.",
			});
		}
		return callerOf(key, typeof facts === "function" ? facts(key) : facts);
	};
}
