import { type Permissions, roleAllows } from "@nightshift/auth";
import type { PersonActor } from "../../../contract";
import type { SpaceMembers } from "../../application/ports";

export type MemberSource = "replica" | "document";

export function inMemorySpaceMembers() {
	const lists: Record<MemberSource, Map<string, Map<string, string>>> = {
		replica: new Map(),
		document: new Map(),
	};
	const allows = (role: string, need: Permissions) =>
		Object.keys(need).length === 0 || roleAllows(role, need);

	const twin = {
		join(
			spaceId: string,
			personId: string,
			role: string,
			where: readonly MemberSource[] = ["replica", "document"],
		) {
			for (const source of where) {
				const members = lists[source].get(spaceId) ?? new Map();
				lists[source].set(spaceId, members);
				members.set(personId, role);
			}
		},

		async may(spaceId: string, person: PersonActor, need: Permissions) {
			const source = person.door === "command" ? "document" : "replica";
			const role = lists[source].get(spaceId)?.get(person.personId);
			if (!role) return "not-a-member" as const;
			return allows(role, need) ? ("yes" as const) : ("no" as const);
		},
	};
	return twin satisfies SpaceMembers;
}

export type InMemorySpaceMembers = ReturnType<typeof inMemorySpaceMembers>;
