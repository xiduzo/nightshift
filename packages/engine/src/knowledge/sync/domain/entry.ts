import { createHash } from "node:crypto";
import type { LearningMode, PageReaderSetting } from "@nightshift/flows";
import { z } from "zod";

export type KnowledgeEntry = {
	sha256: string;
	size: number;
	changedAt: number;
	deviceId: string;
	local?: true;
};

const entrySchema = z.object({
	sha256: z.string().regex(/^[0-9a-f]{64}$/),
	size: z.number().int().min(0),
	changedAt: z.number().finite(),
	deviceId: z.string().min(1),
	local: z.literal(true).optional(),
});

export function entryOf(value: unknown): KnowledgeEntry | null {
	const parsed = entrySchema.safeParse(value);
	if (!parsed.success) return null;
	const { local, ...entry } = parsed.data;
	return local ? { ...entry, local } : entry;
}

export type ContentRef = { kind: "content"; spaceId: string; sha256: string };

export function contentHash(content: Uint8Array): string {
	return createHash("sha256").update(content).digest("hex");
}

export type KnowledgeDocument = {
	readonly name: string;
	entries(): ReadonlyMap<string, KnowledgeEntry>;
	entry(path: string): KnowledgeEntry | undefined;
	listed(): readonly (Pick<KnowledgeEntry, "size" | "changedAt" | "local"> & {
		path: string;
	})[];
	isNew(): boolean;
	apply(change: {
		set?: readonly (readonly [string, KnowledgeEntry])[];
		delete?: readonly string[];
	}): Promise<void>;
	allHashes(): Set<string>;
	meaningOn(): boolean;
	setMeaning(on: boolean): Promise<void>;
	learningMode(): LearningMode;
	setLearningMode(mode: LearningMode): Promise<void>;
	reader(): PageReaderSetting;
	setReader(setting: PageReaderSetting): Promise<void>;
};
