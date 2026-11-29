import type { FlowSources } from "@nightshift/flows";
import { inMemoryAccess } from "../../../../access/adapters/out/in-memory-access";
import { inMemorySync } from "../../../sync/adapters/out/in-memory-sync";
import type { KeptFolder, ScopeFlows } from "../../application/ports";

/**
 * The in-memory adapters of the ports that another slice fills
 * (`@filledBy` in `application/ports.ts`), and `inMemoryKeptPorts`, which
 * gives a use-case test every port of the slice but the log at once. Test
 * code: production code never imports this file.
 */

/** The flows of the projects, set by a test: `sources` by project id. */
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

/** The kept and retired files in memory: each file's text, by project and path. */
export type InMemoryKeptFolder = KeptFolder & {
	/** The files, by `<projectId>:<path>`. */
	files: Map<string, string>;
	/** A file's text, or undefined: no such file. */
	read(projectId: string, path: string): string | undefined;
	/** Puts a file there, as a test sets the folder up. */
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
	};
}

/**
 * Every port of knowledge/kept in memory at once but the log of the notes
 * the steps got, over the real sync and with access over in-memory
 * Members: where each use-case test starts.
 */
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
