import { z } from "zod";

export const personalProjectSchema = z.object({
	id: z.string().regex(/^[\w-]{1,64}$/),
	name: z.string().min(1).max(512),
	remote: z.string().min(1).max(512).nullable(),
	createdAt: z.number().int(),
	removedAt: z.number().int().nullable(),
	clone: z.boolean(),
	folder: z.boolean(),
});
export type PersonalProject = z.infer<typeof personalProjectSchema>;

export const personalMergeInputSchema = z.object({
	personId: z.string().min(1).max(128),
	projects: z.array(personalProjectSchema).max(1_000),
	join: z.array(z.string().min(1).max(64)).max(1_000).default([]),
	dryRun: z.boolean().default(false),
});
export type PersonalMergeInput = z.input<typeof personalMergeInputSchema>;

export const elsewhereProjectSchema = z.object({
	projectId: z.string(),
	name: z.string(),
	remote: z.string(),
	spaceId: z.string(),
	spaceName: z.string(),
	hostProjectId: z.string(),
	joined: z.boolean(),
});
export type ElsewhereProject = z.infer<typeof elsewhereProjectSchema>;

export const personalMergeSchema = z.object({
	spaceId: z.string(),
	projectMap: z.record(z.string(), z.string()),
	personMap: z.record(z.string(), z.string()),
	elsewhere: z.array(elsewhereProjectSchema),
});
export type PersonalMerge = z.infer<typeof personalMergeSchema>;

export type MergeState = "planned" | "mapped" | "moved" | "pushed";

export type MergeProjectView = {
	id: string;
	name: string;
	remote: string | null;
	removed: boolean;
	runs: number;
	into: "new" | "same-remote" | "shared" | "apart";
	sharedSpace: { id: string; name: string } | null;
	renamedFlows: { from: string; to: string }[];
	schedules: number;
};

export type MergePreview = {
	host: { id: string; name: string };
	projects: MergeProjectView[];
	runs: number;
};

export type MergeResult = {
	state: MergeState;
	projects: number;
	runs: number;
	backup: string;
};

export type MergePending = {
	pending: boolean;
	state: MergeState | null;
	hostName: string | null;
	blocked: string | null;
};

export type SplitState = "planned" | "moved" | "done";

export type SplitResult = {
	state: SplitState;
	spaceId: string;
	projects: number;
	runs: number;
	unpinned: number;
	backup: string;
};

export type LeaveResult = {
	host: { id: string; name: string };
	told: boolean;
	split: SplitResult | null;
	waiting: string | null;
	keyKept: boolean;
};
