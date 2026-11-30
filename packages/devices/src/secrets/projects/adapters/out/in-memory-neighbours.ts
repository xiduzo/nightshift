import type { Role } from "@nightshift/auth";
import type { Caller } from "../../../../contract";
import type {
	EnginePlaces,
	KeeperSpaces,
	Members,
	PlacedSteps,
	RoleRules,
	SpaceOffers,
} from "../../application/ports";

export function inMemoryEnginePlaces() {
	const projects = new Map<string, string>();
	const runs = new Map<
		string,
		{ walkerId: string; spaceId: string; projectId: string }
	>();
	const twin = {
		projects,
		runs,
		async spaceOf(projectId: string) {
			return projects.get(projectId) ?? null;
		},
		async runPlace(runId: string) {
			return runs.get(runId) ?? null;
		},
	};
	return twin satisfies EnginePlaces;
}

export function inMemoryKeeperSpaces() {
	const hosts = new Map<string, string>();
	const asked: string[] = [];
	const twin = {
		hosts,
		asked,
		async hostOf(spaceId: string) {
			asked.push(spaceId);
			return hosts.get(spaceId) ?? null;
		},
	};
	return twin satisfies KeeperSpaces;
}

export function inMemoryMembers() {
	const roles = new Map<string, Role>();
	const names = new Map<string, string>();
	const twin = {
		roles,
		personNames: names,
		join(personId: string, spaceId: string, role: Role) {
			roles.set(`${personId} ${spaceId}`, role);
		},
		async roleIn(personId: string, spaceId: string) {
			return roles.get(`${personId} ${spaceId}`) ?? null;
		},
		async names(personIds: readonly string[]) {
			return new Map(
				personIds.flatMap((id) => {
					const name = names.get(id);
					return name === undefined ? [] : [[id, name] as const];
				}),
			);
		},
	};
	return twin satisfies Members;
}

export function inMemoryRoleRules() {
	const twin = {
		savesFlows: (role: Role) => role !== "viewer",
		refusalWords: () => "Your role in this Space does not allow this.",
	};
	return twin satisfies RoleRules;
}

export function inMemoryPlacedSteps() {
	const placedRuns = new Set<string>();
	const twin = {
		placedRuns,
		placed(deviceId: string, run: { runId: string }) {
			return placedRuns.has(`${deviceId} ${run.runId}`);
		},
	};
	return twin satisfies PlacedSteps;
}

export function inMemorySpaceOffers() {
	const offered = new Set<string>();
	const twin = {
		offered,
		async offersInto(deviceId: string, spaceId: string) {
			return offered.has(`${deviceId} ${spaceId}`);
		},
	};
	return twin satisfies SpaceOffers;
}

export function callerOf(
	members: ReturnType<typeof inMemoryMembers>,
	personId = "person-ada",
	deviceId = "device-a",
): Caller {
	return {
		personId,
		deviceId,
		device: { name: deviceId, homeHost: "host.lan" },
		roleIn: (spaceId: string) => members.roleIn(personId, spaceId),
		member: async (spaceId: string) =>
			(await members.roleIn(personId, spaceId)) !== null,
	} as unknown as Caller;
}
