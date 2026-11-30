import { Refusal } from "@nightshift/refusal";
import type { Clock, ProjectSpaces, ThisDevice } from "../../application/ports";
import {
	type InMemoryFlowStore,
	inMemoryFlowStore,
} from "./in-memory-flow-store";

export type InMemoryProjectSpaces = ProjectSpaces & {
	set(projectId: string, spaceId: string): void;
	asked: string[];
};

export function inMemoryProjectSpaces(
	spaces: Record<string, string> = {},
): InMemoryProjectSpaces {
	const known = new Map(Object.entries(spaces));
	const projects: InMemoryProjectSpaces = {
		asked: [],
		set(projectId, spaceId) {
			known.set(projectId, spaceId);
		},
		async spaceOf(projectId) {
			projects.asked.push(projectId);
			const spaceId = known.get(projectId);
			if (spaceId === undefined) {
				throw new Refusal("not-found", "This project does not exist.");
			}
			return spaceId;
		},
	};
	return projects;
}

export function inMemoryThisDevice(id: string): ThisDevice {
	return { id: async () => id };
}

export type InMemoryClock = Clock & { set(at: number): void };

export function inMemoryClock(at: number): InMemoryClock {
	let now = at;
	return Object.assign(() => now, {
		set(next: number) {
			now = next;
		},
	});
}

export function inMemoryStorePorts(): {
	store: InMemoryFlowStore;
	projects: InMemoryProjectSpaces;
	device: ThisDevice;
	clock: InMemoryClock;
} {
	const store = inMemoryFlowStore();
	store.seed("project");
	return {
		store,
		projects: inMemoryProjectSpaces({ project: "space" }),
		device: inMemoryThisDevice("laptop"),
		clock: inMemoryClock(1000),
	};
}
