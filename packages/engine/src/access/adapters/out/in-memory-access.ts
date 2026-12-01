import { RoleRefusal } from "@nightshift/auth";
import { type Actor, NIGHT_SHIFT, type PersonActor } from "../../../contract";
import { mayAct } from "../../application/may-act";
import { openRun } from "../../application/open-run";
import { openSpace } from "../../application/open-space";
import { RunNotFound, SpaceNotFound } from "../../domain/refusals";
import { inMemoryRunRecords } from "./in-memory-run-records";
import { inMemorySpaceMembers } from "./in-memory-space-members";

type SpaceRole = "owner" | "admin" | "member" | "viewer";

type AccessAnswer = "yes" | "no" | "not-found" | "too-late";

export function inMemoryAccess(walkerId?: string) {
	const ports = {
		runs: inMemoryRunRecords(walkerId),
		members: inMemorySpaceMembers(),
		RoleRefusal,
	};
	const twin = {
		...ports,
		openRun: openRun(ports),
		openSpace: openSpace(ports),
		mayAct: mayAct(ports),

		as(role: SpaceRole, spaceId: string): PersonActor {
			const personId = `the-${role}`;
			ports.members.join(spaceId, personId, role);
			return { personId, door: "session" };
		},

		async whoMay(
			spaceId: string,
			act: (actor: Actor) => Promise<unknown>,
			effects: () => unknown = () => null,
		) {
			const ask = async (actor: Actor): Promise<AccessAnswer> => {
				const before = JSON.stringify(await effects());
				const refused = async (answer: AccessAnswer): Promise<AccessAnswer> =>
					JSON.stringify(await effects()) === before ? answer : "too-late";
				try {
					await act(actor);
				} catch (error) {
					if (error instanceof RoleRefusal) return refused("no");
					if (error instanceof SpaceNotFound || error instanceof RunNotFound) {
						return refused("not-found");
					}
				}
				return "yes";
			};
			const stranger: PersonActor = { personId: "a-stranger", door: "session" };
			return {
				stranger: await ask(stranger),
				viewer: await ask(twin.as("viewer", spaceId)),
				member: await ask(twin.as("member", spaceId)),
				admin: await ask(twin.as("admin", spaceId)),
				owner: await ask(twin.as("owner", spaceId)),
				nightShift: await ask(NIGHT_SHIFT),
			};
		},
	};
	return twin;
}

export type InMemoryAccess = ReturnType<typeof inMemoryAccess>;

export function allowing(
	...roles: readonly SpaceRole[]
): Awaited<ReturnType<InMemoryAccess["whoMay"]>> {
	const answer = (role: SpaceRole) => (roles.includes(role) ? "yes" : "no");
	return {
		stranger: "not-found",
		viewer: answer("viewer"),
		member: answer("member"),
		admin: answer("admin"),
		owner: answer("owner"),
		nightShift: "yes",
	};
}
