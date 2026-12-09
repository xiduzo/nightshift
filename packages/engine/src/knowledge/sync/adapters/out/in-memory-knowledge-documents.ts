import {
	DEFAULT_PAGE_READER,
	type LearningMode,
	learningModeOf,
	type PageReaderSetting,
	pageReaderSettingSchema,
} from "@nightshift/flows";
import { isKnowledgePath, listedFiles } from "../../../files";
import type { KnowledgeDocuments } from "../../application/ports";
import {
	entryOf,
	type KnowledgeDocument,
	type KnowledgeEntry,
} from "../../domain/entry";

export function inMemoryKnowledgeDocuments() {
	const documents = new Map<
		string,
		{ files: Map<string, unknown>; settings: Map<string, unknown> }
	>();
	const updated = new Set<string>();
	const of = (projectId: string) => {
		const document = documents.get(projectId) ?? {
			files: new Map<string, unknown>(),
			settings: new Map<string, unknown>(),
		};
		documents.set(projectId, document);
		return document;
	};
	const change = (projectId: string, apply: () => void) => {
		apply();
		updated.add(projectId);
		twin.changes.push(projectId);
	};
	const twin = {
		changes: [] as string[],
		listRaw(projectId: string, path: string, value: unknown) {
			change(projectId, () => of(projectId).files.set(path, value));
		},
		async open(projectId: string): Promise<KnowledgeDocument> {
			const { files, settings } = of(projectId);
			const meaningOn = () => settings.get("meaning") !== false;
			const learningMode = (): LearningMode =>
				learningModeOf(settings.get("learning"));
			const reader = (): PageReaderSetting => {
				const parsed = pageReaderSettingSchema.safeParse(
					settings.get("reader"),
				);
				return parsed.success ? parsed.data : DEFAULT_PAGE_READER;
			};
			const entries = () => {
				const entries = new Map<string, KnowledgeEntry>();
				for (const [path, value] of files) {
					if (!isKnowledgePath(path)) continue;
					const entry = entryOf(value);
					if (entry) entries.set(path, entry);
				}
				return entries;
			};
			return {
				name: `knowledge:${projectId}`,
				entries,
				entry: (path) =>
					(isKnowledgePath(path) && entryOf(files.get(path))) || undefined,
				listed: () => listedFiles(entries()),
				isNew: () => !updated.has(projectId),
				async apply({ set = [], delete: removed = [] }) {
					if (removed.length === 0 && set.length === 0) return;
					change(projectId, () => {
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
					change(projectId, () =>
						on ? settings.delete("meaning") : settings.set("meaning", false),
					);
				},
				learningMode,
				async setLearningMode(mode) {
					if (learningMode() === mode) return;
					change(projectId, () => settings.set("learning", mode));
				},
				reader,
				async setReader(setting) {
					const next = pageReaderSettingSchema.parse(setting);
					if (JSON.stringify(reader()) === JSON.stringify(next)) return;
					change(projectId, () =>
						next.kind === "nightshift"
							? settings.delete("reader")
							: settings.set("reader", next),
					);
				},
			};
		},
		async remove(projectId: string) {
			documents.delete(projectId);
			updated.delete(projectId);
		},
		async sizes() {
			return [...documents]
				.filter(([projectId]) => updated.has(projectId))
				.map(([projectId, { files }]) => ({
					projectId,
					bytes: JSON.stringify([...files]).length,
				}));
		},
	};
	return twin satisfies KnowledgeDocuments;
}

export type InMemoryKnowledgeDocuments = ReturnType<
	typeof inMemoryKnowledgeDocuments
>;
