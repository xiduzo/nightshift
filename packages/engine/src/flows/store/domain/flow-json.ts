import {
	diffFlows,
	FLOW_DIFF_VERSION,
	FLOW_VERSION,
	flowDiffSummary,
	readFlow,
	stableJson,
} from "@nightshift/flows";
import { z } from "zod";

export type FlowRead = { revisions?: boolean };

export function same(a: unknown, b: unknown): boolean {
	return stableJson(a) === stableJson(b);
}

export type FlowFormat = "older" | "current" | "newer";

export function formatOf(version: number): FlowFormat {
	if (version === FLOW_VERSION) return "current";
	return version < FLOW_VERSION ? "older" : "newer";
}

export const revisionKinds = [
	"save",
	"restore",
	"import",
	"merge",
	"copy",
	"upgrade",
	"infer",
] as const;
export type RevisionKind = (typeof revisionKinds)[number];

const revisionChangesSchema = z.object({
	version: z.number(),
	before: z.string(),
	summary: z
		.object({
			added: z.number(),
			removed: z.number(),
			changed: z.number(),
			moved: z.number(),
			edges: z.number(),
			other: z.number(),
			empty: z.boolean(),
		})
		.nullable(),
});
export type RevisionChanges = z.infer<typeof revisionChangesSchema>;

const flowRevisionSchema = z.object({
	id: z.string(),
	at: z.number(),
	personId: z.string().nullable(),
	deviceId: z.string(),
	kind: z.enum(revisionKinds),
	flow: z.looseObject({ version: z.number() }),
	changes: revisionChangesSchema.optional().catch(undefined),
});
export type FlowRevision = z.infer<typeof flowRevisionSchema>;

export function changesSince(
	before: { id: string; flow: unknown } | undefined,
	flow: unknown,
): { changes?: RevisionChanges } {
	if (before === undefined) return {};
	const older = readFlow(before.flow).flow;
	const newer = readFlow(flow).flow;
	return {
		changes: {
			version: FLOW_DIFF_VERSION,
			before: before.id,
			summary: older && newer ? flowDiffSummary(diffFlows(older, newer)) : null,
		},
	};
}

export function readableRevision(value: unknown): FlowRevision | null {
	const parsed = flowRevisionSchema.safeParse(value);
	return parsed.success && parsed.data.flow.version <= FLOW_VERSION
		? parsed.data
		: null;
}
