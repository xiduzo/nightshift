import type { FlowSources } from "@nightshift/flows";
import { inMemoryAccess } from "../../../../access/adapters/out/in-memory-access";
import { inMemorySync } from "../../../sync/adapters/out/in-memory-sync";
import type { KeptFolder, ScopeFlows } from "../../application/ports";

export type InMemoryScopeFlows = ScopeFlows & {
	sources: Map<string, FlowSources>;
};

export function inMemoryScopeFlows(): InMemoryScopeFlows {
	const twin: InMemoryScopeFlows = {
		sources: new Map(),
		flows: async (projectId) => twin.sources.get(projectId) ?? {},
	};
	return twin;
}

export type InMemoryKeptFolder = KeptFolder & {
	files: Map<string, string>;
	read(projectId: string, path: string): string | undefined;
	put(projectId: string, path: string, text: string): void;
};

export function inMemoryKeptFolder(): InMemoryKeptFolder {
	const files = new Map<string, string>();
	const key = (projectId: string, path: string) => `${projectId}:${path}`;
	return {
		files,
		read: (projectId, path) => files.get(key(projectId, path)),
		put(projectId, path, text) {
			files.set(key(projectId, path), text);
		},
		text: async (projectId, path) => files.get(key(projectId, path)) ?? null,
		async append(projectId, path, text) {
			const at = key(projectId, path);
			files.set(at, `${files.get(at) ?? ""}${text}`);
		},
		async write(projectId, path, text) {
			files.set(key(projectId, path), text);
		},
		async remove(projectId, path) {
			files.delete(key(projectId, path));
		},
		async paths(projectId, dir) {
			const start = key(projectId, `${dir}/`);
			return [...files.keys()]
				.filter((at) => at.startsWith(start))
				.map((at) => at.slice(projectId.length + 1));
		},
	};
}

export function inMemoryKeptPorts(sync = inMemorySync()) {
	return {
		access: inMemoryAccess(),
		folder: inMemoryKeptFolder(),
		sync,
		documents: sync.documents,
		archive: sync.archive,
		status: sync.status,
		holds: sync.reconciler,
		flows: inMemoryScopeFlows(),
		now: () => 1_700_000_000_000,
	};
}
