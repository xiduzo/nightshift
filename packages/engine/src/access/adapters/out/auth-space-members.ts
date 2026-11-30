import { type Permissions, roleAllows, wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import type { SpaceMembers } from "../../application/ports";

export type AuthSpaceMembersDeps = {
	db: Database;
	documentRole(spaceId: string, personId: string): Promise<string | null>;
};

function allows(role: string, need: Permissions): boolean {
	return Object.keys(need).length === 0 || roleAllows(role, need);
}

export function authSpaceMembers(deps: AuthSpaceMembersDeps): SpaceMembers {
	const spaces = wireSpaces({ db: deps.db });
	return {
		async may(spaceId, person, need) {
			const role =
				person.door === "command"
					? await deps.documentRole(spaceId, person.personId)
					: await spaces.findRole({
							personId: person.personId,
							spaceId,
						});
			if (!role) return "not-a-member";
			return allows(role, need) ? "yes" : "no";
		},
	};
}
