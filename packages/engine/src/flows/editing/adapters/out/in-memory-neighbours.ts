import { Refusal } from "@nightshift/refusal";
import { inMemoryAccess } from "../../../../access/adapters/out/in-memory-access";
import type { MemoryFlow, NodeMemory as Remembered } from "../../../../memory";
import type { UsageMoment } from "../../../../usage";
import type { KeptFlow, KeptValue } from "../../../../variables";
import { inMemoryFlows } from "../../../store/adapters/out/in-memory-flows";
import type {
	FlowUsage,
	KeptValues,
	Names,
	NodeMemory,
	SpaceProjects,
} from "../../application/ports";
import { revisionChanges } from "../../domain/revisions";

export type InMemorySpaceProjects = SpaceProjects & {
	checked: { projectId: string; spaceId: string }[];
};

export function inMemorySpaceProjects(
	spaces: Record<string, string>,
): InMemorySpaceProjects {
	const projects: InMemorySpaceProjects = {
		checked: [],
		async inSpace(projectId, spaceId) {
			projects.checked.push({ projectId, spaceId });
			if (spaces[projectId] !== spaceId) {
				throw new Refusal("not-found", "This project does not exist.");
			}
		},
	};
	return projects;
}

export function inMemoryNames(
	persons: Record<string, string> = {},
	devices: Record<string, string> = {},
): Names {
	const pick = (names: Record<string, string>, ids: readonly string[]) =>
		new Map(ids.flatMap((id) => (names[id] ? [[id, names[id]] as const] : [])));
	return {
		persons: async (ids) => pick(persons, ids),
		devices: async (ids) => pick(devices, ids),
	};
}

export type InMemoryKeptValues = KeptValues & {
	values: KeptValue[];
	resets: { flow: KeptFlow; name: string }[];
};

export function inMemoryKeptValues(
	values: KeptValue[] = [],
): InMemoryKeptValues {
	const kept: InMemoryKeptValues = {
		values,
		resets: [],
		list: async () => [...kept.values],
		async reset(flow, name) {
			kept.resets.push({ flow, name });
		},
	};
	return kept;
}

export type InMemoryNodeMemory = NodeMemory & {
	remembered: Remembered[];
	forgets: { flow: MemoryFlow; node: string; scope?: string }[];
};

export function inMemoryNodeMemory(
	remembered: Remembered[] = [],
): InMemoryNodeMemory {
	const memory: InMemoryNodeMemory = {
		remembered,
		forgets: [],
		list: async () => [...memory.remembered],
		async forget(flow, node, scope) {
			memory.forgets.push({
				flow,
				node,
				...(scope !== undefined ? { scope } : {}),
			});
		},
	};
	return memory;
}

export type InMemoryFlowUsage = FlowUsage & { notes: UsageMoment[] };

export function inMemoryFlowUsage(): InMemoryFlowUsage {
	const usage: InMemoryFlowUsage = {
		notes: [],
		note(moment) {
			usage.notes.push(moment);
		},
	};
	return usage;
}

export function inMemoryEditingPorts() {
	const access = inMemoryAccess();
	access.members.join("space", "ada", "member");
	access.members.join("elsewhere", "ada", "member");
	const spaces = {
		project: "space",
		other: "space",
		elsewhere: "another-space",
	};
	return {
		access,
		projects: inMemorySpaceProjects(spaces),
		flows: inMemoryFlows(spaces),
		names: inMemoryNames({ ada: "Ada" }, { laptop: "Laptop" }),
		usage: inMemoryFlowUsage(),
		kept: inMemoryKeptValues(),
		memory: inMemoryNodeMemory(),
		changes: revisionChanges(),
	};
}
