import { roleAllows, wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import type { MemberSpaces } from "../../application/ports";

export type AuthMemberSpacesDeps = { db: Database };

export function authMemberSpaces(deps: AuthMemberSpacesDeps): MemberSpaces {
	const spaces = wireSpaces({ db: deps.db });
	return {
		async of(person, need) {
			const listed = await spaces.listSpaces({ personId: person.personId });
			return listed.map((space) => ({
				id: space.id,
				name: space.name,
				allowed: Object.keys(need).length === 0 || roleAllows(space.role, need),
			}));
		},
	};
}
