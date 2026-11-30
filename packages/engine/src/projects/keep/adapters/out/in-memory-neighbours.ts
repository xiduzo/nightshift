import { Refusal } from "@nightshift/refusal";
import type { RowBatch } from "../../../../contract";
import type { Branches } from "../../../../git";
import type {
	NewIds,
	ProjectDirectory,
	ProjectLog,
	Repos,
	SpaceHolds,
	ThisDevice,
} from "../../application/ports";

export const HERE = "this-computer";

export function inMemoryProjectLog(run: (batch: RowBatch) => Promise<void>) {
	const facts: Parameters<ProjectLog["append"]>[0][] = [];
	const log = {
		facts,
		async append(fact: Parameters<ProjectLog["append"]>[0], before?: RowBatch) {
			if (before) await run(before);
			facts.push(fact);
		},
	};
	return log satisfies ProjectLog;
}

export function inMemoryRepos() {
	const repos = new Map<
		string,
		{ top: string; origin: string | null; branches: Branches }
	>();
	const folders = new Set<string>();
	const twin = {
		add(path: string, origin: string | null = null, top = path) {
			repos.set(path, {
				top,
				origin,
				branches: { current: "main", local: ["main"], remote: [] },
			});
			folders.add(top);
		},
		remove(path: string) {
			folders.delete(path);
		},
		async topLevel(path: string) {
			const repo = repos.get(path);
			if (!repo)
				throw new Refusal("invalid", `${path} is not a git repository.`);
			return repo.top;
		},
		async origin(path: string) {
			return [...repos.values()].find((r) => r.top === path)?.origin ?? null;
		},
		async branches(path: string) {
			const repo = [...repos.values()].find((r) => r.top === path);
			return repo?.branches ?? { current: null, local: [], remote: [] };
		},
		exists: (path: string) => folders.has(path),
	};
	return twin satisfies Repos;
}

export function inMemoryProjectDirectory() {
	const names = new Map<string, string>();
	const hosted = new Set<string>();
	const twin = {
		name(deviceId: string, name: string) {
			names.set(deviceId, name);
		},
		hostElsewhere(spaceId: string) {
			hosted.add(spaceId);
		},
		async names(ids: readonly string[]) {
			return new Map(
				ids.flatMap((id) => {
					const name = names.get(id);
					return name === undefined ? [] : [[id, name] as const];
				}),
			);
		},
		async hostedElsewhere(spaceId: string) {
			return hosted.has(spaceId);
		},
	};
	return twin satisfies ProjectDirectory;
}

export function inMemorySpaceHolds() {
	const held = new Set<string>();
	const twin = {
		held,
		async unlessHeld<T>(spaceId: string, work: () => Promise<T>): Promise<T> {
			if (held.has(spaceId)) throw new Refusal("unavailable", "held");
			return work();
		},
	};
	return twin satisfies SpaceHolds;
}

export function inMemoryThisDevice() {
	return { deviceId: async () => HERE } satisfies ThisDevice;
}

export function inMemoryIds() {
	let next = 0;
	return { projectId: () => `project-${++next}` } satisfies NewIds;
}
