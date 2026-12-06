import { inMemoryFiles } from "../../../files/adapters/out/in-memory-files";
import { inMemoryLearnings } from "../../../learnings/adapters/out/in-memory-learnings";
import type { PageReaders } from "../../../readers";
import { inMemorySearch } from "../../../search/adapters/out/in-memory-search";
import { inMemorySync } from "../../../sync/adapters/out/in-memory-sync";
import type { NoteRecords, StepBrief } from "../../application/ports";
import type { PickRecord } from "../../domain/step-notes";
import { inMemoryKeptNotes } from "./in-memory-kept-notes";

function stepPageReaders(events: string[]) {
	const twin = {
		failOpen: null as Error | null,
		async forStep(projectId: string) {
			events.push(`reader ${projectId}`);
			if (twin.failOpen) throw twin.failOpen;
			return {
				env: { NS_READER_URL: `http://reader/${projectId}` },
				close: async () => {
					events.push(`close reader ${projectId}`);
				},
			};
		},
	};
	return twin satisfies Pick<PageReaders, "forStep">;
}

export function inMemoryStepBrief() {
	const twin = {
		sessions: [] as Parameters<StepBrief["session"]>[0][],
		env: (folder: string) => ({ NS_KNOWLEDGE: folder }),
		session(input: Parameters<StepBrief["session"]>[0]) {
			twin.sessions.push(input);
			return { env: { NS_KNOWLEDGE: input.folder }, addDirs: [input.folder] };
		},
	};
	return twin satisfies StepBrief;
}

export function inMemoryNoteRecords() {
	const twin = {
		of: new Map<string, PickRecord>(),
		fail: null as Error | null,
		async records() {
			if (twin.fail) throw twin.fail;
			return twin.of;
		},
	};
	return twin satisfies NoteRecords;
}

function noted<
	Name extends string,
	Part extends Record<Name, (...args: never[]) => unknown>,
>(
	part: Part,
	name: Name,
	note: (...args: Parameters<Part[Name]>) => void,
): void {
	const call = part[name] as unknown as (...args: unknown[]) => unknown;
	Object.assign(part, {
		[name]: (...args: Parameters<Part[Name]>) => {
			note(...args);
			return call(...args);
		},
	});
}

export function inMemoryStepsPorts() {
	const sync = inMemorySync();
	const events = sync.holds;
	const files = inMemoryFiles(sync);
	const { folders, reader, views } = files;
	const search = inMemorySearch(sync, folders);
	const learnings = inMemoryLearnings(sync, search);
	noted(folders, "ensure", (projectId) => events.push(`ensure ${projectId}`));
	noted(folders, "scan", (projectId) => events.push(`scan ${projectId}`));
	noted(files, "writeIndex", ({ dir }) => events.push(`index ${dir}`));
	noted(files, "openView", (source, _all, only) =>
		events.push(`view ${source} ${only.join(",")}`),
	);
	noted(views, "remove", (view) => events.push(`remove ${view}`));
	noted(reader, "read", (projectId, path) =>
		events.push(`read ${projectId} ${path}`),
	);
	noted(search, "search", (projectId) => events.push(`search ${projectId}`));
	noted(search, "refresh", (projectId) => events.push(`refresh ${projectId}`));
	return {
		events,
		copy: sync.copy,
		holds: sync.reconciler,
		folders,
		files,
		views,
		reader,
		search,
		learnings,
		notes: inMemoryKeptNotes(),
		records: inMemoryNoteRecords(),
		readers: stepPageReaders(events),
		brief: inMemoryStepBrief(),
	};
}
