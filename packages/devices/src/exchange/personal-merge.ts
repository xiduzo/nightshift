import type { DeviceKeyAccess } from "@nightshift/auth";
import { roleAllows, wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import type { PeerProjects } from "@nightshift/engine";
import type { TakenProjects } from "@nightshift/engine/projects";
import { Refusal } from "@nightshift/refusal";
import type {
	ElsewhereProject,
	PersonalMerge,
	PersonalMergeInput,
} from "../contract";

type Taking = {
	define: NonNullable<TakenProjects["define"]>[number][];
	restore: string[];
	clones: NonNullable<TakenProjects["clones"]>[number][];
};

export async function mergePersonalHere(
	deps: {
		db: Database;
		projects: Pick<PeerProjects, "matching" | "take">;
		hostedElsewhere(spaceId: string): Promise<boolean>;
	},
	key: DeviceKeyAccess,
	device: { name: string },
	input: PersonalMergeInput,
): Promise<PersonalMerge> {
	const { db, projects: engineProjects } = deps;
	const bound = wireSpaces({ db });
	const spaceId =
		(await bound.personal.findPersonalSpaceBySlug({
			personId: key.personId,
		})) ?? (await bound.personal.findPersonalSpace({ personId: key.personId }));
	if (spaceId === null) {
		throw new Refusal(
			"not-found",
			"Your personal Space is not on this Host. Sign in on the Host once, then try again.",
		);
	}
	if (await deps.hostedElsewhere(spaceId)) {
		throw new Refusal(
			"conflict",
			"This Host does not keep your personal Space itself.",
		);
	}
	const projects = input.projects;
	const join = new Set(input.join ?? []);
	const known = await engineProjects.matching({
		ids: projects.map((p) => p.id),
		remotes: projects.flatMap((p) => (p.remote === null ? [] : [p.remote])),
	});
	const byId = new Map(known.map((row) => [row.id, row]));
	const byRemote = new Map(
		known.flatMap((row) => (row.remote === null ? [] : [[row.remote, row]])),
	);
	const spaces = new Map(
		(await bound.listSpaces({ personId: key.personId })).map((space) => [
			space.id,
			space,
		]),
	);

	const projectMap: Record<string, string> = {};
	const elsewhere: ElsewhereProject[] = [];
	const taken = new Map<string, Taking>();
	const takenBy = (target: string) => {
		let found = taken.get(target);
		if (!found) {
			found = { define: [], restore: [], clones: [] };
			taken.set(target, found);
		}
		return found;
	};
	const clone = (target: string, projectId: string) =>
		takenBy(target).clones.push({
			projectId,
			deviceId: key.deviceId,
			deviceName: device.name,
		});

	for (const p of projects) {
		const taken = byId.get(p.id);
		if (taken) {
			if (taken.spaceId !== spaceId) {
				throw new Refusal(
					"conflict",
					`The project ${p.name} has the id of another project on this Host. Nothing was merged.`,
				);
			}
			projectMap[p.id] = p.id;
			if (p.clone) clone(spaceId, p.id);
			continue;
		}
		const there = p.remote === null ? undefined : byRemote.get(p.remote);
		if (there && there.spaceId === spaceId) {
			projectMap[p.id] = there.id;
			if (there.removedAt !== null && p.removedAt === null) {
				takenBy(spaceId).restore.push(there.id);
			}
			if (p.clone) clone(spaceId, there.id);
			continue;
		}
		const space = there ? spaces.get(there.spaceId) : undefined;
		if (there && space && p.remote !== null) {
			const joined =
				join.has(p.id) && roleAllows(space.role, { project: ["add"] });
			elsewhere.push({
				projectId: p.id,
				name: p.name,
				remote: p.remote,
				spaceId: space.id,
				spaceName: space.name,
				hostProjectId: there.id,
				joined,
			});
			if (joined) {
				projectMap[p.id] = there.id;
				if (p.clone) clone(space.id, there.id);
				continue;
			}
		}
		projectMap[p.id] = p.id;
		takenBy(spaceId).define.push({
			id: p.id,
			name: p.name,
			remote: there ? null : p.remote,
			folder: p.folder,
			createdAt: p.createdAt,
			removedAt: p.removedAt,
		});
		if (p.clone) clone(spaceId, p.id);
	}

	if (!input.dryRun) {
		const order = [spaceId, ...[...taken.keys()].filter((s) => s !== spaceId)];
		for (const target of order) {
			const into = taken.get(target);
			if (into) await engineProjects.take(target, into);
		}
	}

	return {
		spaceId,
		projectMap,
		personMap:
			input.personId === key.personId ? {} : { [input.personId]: key.personId },
		elsewhere,
	};
}
