import type { Database } from "@nightshift/db";
import {
	DEFAULT_LEARNING_MODE,
	DEFAULT_PAGE_READER,
	type LearningMode,
	learningModeOf,
	type PageReaderSetting,
	pageReaderSettingSchema,
} from "@nightshift/flows";
import {
	createSyncedDocuments,
	documentId,
	documentName,
	documentRows,
	type PersistedDocument,
	type SyncedDocuments,
} from "../../../../documents";
import {
	isKnowledgePath,
	type KnowledgeFile,
	listedFiles,
} from "../../../files";
import type { KnowledgeDocuments } from "../../application/ports";
import {
	entryOf,
	type KnowledgeDocument,
	type KnowledgeEntry,
} from "../../domain/entry";

const LEARNING_SETTING = "learning";
const SWITCH_SETTING = "learnFromRuns";

async function removeLearnSwitch(document: PersistedDocument): Promise<void> {
	const settings = document.doc.getMap<unknown>("settings");
	if (!settings.has(SWITCH_SETTING)) return;
	const wasOff = settings.get(SWITCH_SETTING) === false;
	await document.change(() => {
		if (wasOff && !settings.has(LEARNING_SETTING)) {
			settings.set(LEARNING_SETTING, "off" satisfies LearningMode);
		}
		settings.delete(SWITCH_SETTING);
	});
	console.info(
		`[knowledge] removed the setting "${SWITCH_SETTING}" of ${document.name}: it is now the mode "${learningModeOf(settings.get(LEARNING_SETTING))}".`,
	);
}

type FilesMap = ReturnType<PersistedDocument["doc"]["getMap"]>;

function entriesOf(files: FilesMap): Map<string, KnowledgeEntry> {
	const entries = new Map<string, KnowledgeEntry>();
	for (const [path, value] of files.entries()) {
		if (!isKnowledgePath(path)) continue;
		const entry = entryOf(value);
		if (entry) entries.set(path, entry);
	}
	return entries;
}

type KeptFiles = {
	entries(): ReadonlyMap<string, KnowledgeEntry>;
	listed(): readonly KnowledgeFile[];
};

function keptFiles(files: FilesMap): KeptFiles {
	let entries: ReadonlyMap<string, KnowledgeEntry> | null = null;
	let listed: readonly KnowledgeFile[] | null = null;
	files.observe(() => {
		entries = null;
		listed = null;
	});
	const kept = {
		entries() {
			entries ??= entriesOf(files);
			return entries;
		},
		listed() {
			listed ??= listedFiles(kept.entries());
			return listed;
		},
	};
	return kept;
}

function knowledgeDocument(
	document: PersistedDocument,
	keptOf: (files: FilesMap) => KeptFiles,
): KnowledgeDocument {
	const files = document.doc.getMap<unknown>("files");
	const kept = keptOf(files);
	const settings = document.doc.getMap<unknown>("settings");
	const meaningOn = () => settings.get("meaning") !== false;
	const learningMode = (): LearningMode =>
		learningModeOf(settings.get(LEARNING_SETTING));
	const reader = (): PageReaderSetting => {
		const parsed = pageReaderSettingSchema.safeParse(settings.get("reader"));
		return parsed.success ? parsed.data : DEFAULT_PAGE_READER;
	};
	return {
		name: document.name,
		entries: kept.entries,
		entry: (path) =>
			(isKnowledgePath(path) && entryOf(files.get(path))) || undefined,
		listed: kept.listed,
		isNew: () => document.doc.store.clients.size === 0,
		async apply(change) {
			const removed = change.delete ?? [];
			const set = change.set ?? [];
			if (removed.length === 0 && set.length === 0) return;
			await document.change(() => {
				for (const path of removed) files.delete(path);
				for (const [path, entry] of set) files.set(path, entry);
			});
		},
		allHashes() {
			const hashes = new Set<string>();
			for (const value of files.values()) {
				const sha256 = (value as { sha256?: unknown } | null)?.sha256;
				if (typeof sha256 === "string") hashes.add(sha256);
			}
			return hashes;
		},
		meaningOn,
		async setMeaning(on) {
			if (meaningOn() === on) return;
			await document.change(() => {
				if (on) settings.delete("meaning");
				else settings.set("meaning", false);
			});
		},
		learningMode,
		async setLearningMode(mode) {
			if (learningMode() === mode) return;
			await document.change(() => {
				if (mode === DEFAULT_LEARNING_MODE) settings.delete(LEARNING_SETTING);
				else settings.set(LEARNING_SETTING, mode);
			});
		},
		reader,
		async setReader(setting) {
			const next = pageReaderSettingSchema.parse(setting);
			if (JSON.stringify(reader()) === JSON.stringify(next)) return;
			await document.change(() => {
				if (next.kind === "nightshift") settings.delete("reader");
				else settings.set("reader", next);
			});
		},
	};
}

export function yjsKnowledgeDocuments(options: {
	db: Database;
	documents?: SyncedDocuments;
}): KnowledgeDocuments {
	const documents =
		options.documents ?? createSyncedDocuments({ db: options.db });
	const kept = new WeakMap<FilesMap, KeptFiles>();
	const keptOf = (files: FilesMap) => {
		const known = kept.get(files);
		if (known) return known;
		const made = keptFiles(files);
		kept.set(files, made);
		return made;
	};
	return {
		async open(projectId) {
			const document = await documents.open(
				documentName("knowledge", projectId),
			);
			await removeLearnSwitch(document);
			return knowledgeDocument(document, keptOf);
		},
		remove: (projectId) =>
			documents.remove(documentName("knowledge", projectId)),
		async sizes() {
			const rows = await documentRows(options.db).sizes(
				documentName("knowledge", ""),
			);
			return rows.flatMap(({ name, bytes }) => {
				const projectId = documentId("knowledge", name);
				return projectId === null ? [] : [{ projectId, bytes }];
			});
		},
	};
}
