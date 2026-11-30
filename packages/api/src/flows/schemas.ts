import {
	type FlowExport,
	type FlowNotice,
	type FlowRevisionItem,
	type FlowRevisionView,
	type KeptValue,
	type NodeMemory,
	revisionKinds,
	type SavedFlow,
} from "@nightshift/engine";
import {
	type FlowDiff,
	type FlowDiffSummary,
	type FlowIssue,
	type FlowListItem,
	type FlowNode,
	type FlowNodeType,
	flowSchema,
	type LoadedFlow,
	NODE_TYPE_LABEL,
} from "@nightshift/flows";
import { z } from "zod";

import { exact } from "../output";

export const flowIssueSchema = exact<FlowIssue>()(
	z.object({
		severity: z.enum(["error", "warning"]),
		message: z.string(),
		nodeId: z.string().optional(),
		edgeId: z.string().optional(),
		sectionId: z.string().optional(),
	}),
);

export const flowListItemSchema = exact<FlowListItem>()(
	z.object({
		name: z.string(),
		path: z.string(),
		description: z.string().nullable(),
		nodeCount: z.number().nullable(),
		errorCount: z.number(),
		inputs: flowSchema.shape.inputs,
		callers: z.array(z.string()),
		devices: z.object({ ids: z.array(z.string()) }),
		nodeTypes: z.array(
			z.object({
				type: z.enum(
					Object.keys(NODE_TYPE_LABEL) as [FlowNodeType, ...FlowNodeType[]],
				),
				count: z.number(),
			}),
		),
		gateCount: z.number(),
		signals: z.array(z.string()),
	}),
);

export const loadedFlowSchema = exact<LoadedFlow>()(
	z.object({
		name: z.string(),
		path: z.string(),
		flow: flowSchema.nullable(),
		flowUnread: z.enum(["older", "newer", "invalid"]).optional(),
		issues: z.array(flowIssueSchema),
	}),
);

export const keptValueSchema = exact<KeptValue>()(
	z.object({
		name: z.string(),
		value: z.json(),
		runId: z.string(),
		updatedAt: z.number(),
	}),
);

export const nodeMemorySchema = exact<NodeMemory>()(
	z.object({
		node: z.string(),
		scope: z.string(),
		keys: z.number(),
		value: z.json().optional(),
		runId: z.string(),
		updatedAt: z.number(),
	}),
);

export const flowNoticeSchema = exact<FlowNotice>()(
	z.object({
		id: z.string(),
		at: z.number(),
		deviceId: z.string(),
		kind: z.string(),
		message: z.string(),
	}),
);

const shape = flowSchema.shape;
const nodeSchema = shape.nodes.element;
const edgeSchema = shape.edges.element;

function listDiffSchema<T extends z.ZodType>(item: T) {
	return z.object({
		added: z.array(item),
		removed: z.array(item),
		changed: z.array(
			z.object({ before: item, after: item, fields: z.array(z.string()) }),
		),
	});
}

const positionSchema: z.ZodType<FlowNode["position"]> = z.object({
	x: z.number(),
	y: z.number(),
});

export const flowDiffSchema = exact<FlowDiff>()(
	z.object({
		nodes: z.object({
			added: z.array(nodeSchema),
			removed: z.array(nodeSchema),
			changed: z.array(
				z.object({
					id: z.string(),
					before: nodeSchema,
					after: nodeSchema,
					fields: z.array(z.string()),
					moved: z.boolean(),
				}),
			),
			moved: z.array(
				z.object({
					id: z.string(),
					before: positionSchema,
					after: positionSchema,
				}),
			),
		}),
		edges: listDiffSchema(edgeSchema),
		inputs: listDiffSchema(shape.inputs.unwrap().element),
		outputs: listDiffSchema(shape.outputs.unwrap().element),
		variables: listDiffSchema(shape.variables.unwrap().element),
		sections: listDiffSchema(shape.sections.unwrap().element),
		flow: z.array(z.string()),
	}),
);

const flowDiffSummarySchema = exact<FlowDiffSummary>()(
	z.object({
		added: z.number(),
		removed: z.number(),
		changed: z.number(),
		moved: z.number(),
		edges: z.number(),
		other: z.number(),
		empty: z.boolean(),
	}),
);

const revisionNameSchema = z.object({
	id: z.string(),
	name: z.string().nullable(),
});

export const flowRevisionItemSchema = exact<FlowRevisionItem>()(
	z.object({
		id: z.string(),
		at: z.number(),
		kind: z.enum(revisionKinds),
		person: revisionNameSchema.nullable(),
		device: revisionNameSchema,
		current: z.boolean(),
		changes: flowDiffSummarySchema.nullable(),
	}),
);

export const flowRevisionViewSchema = exact<FlowRevisionView>()(
	z.object({
		revision: flowRevisionItemSchema.extend({ flow: flowSchema.nullable() }),
		against: z.object({
			revisionId: z.string().nullable(),
			flow: flowSchema.nullable(),
		}),
		diff: flowDiffSchema.nullable(),
	}),
);

export const flowExportSchema = exact<FlowExport>()(
	z.object({ fileName: z.string(), json: z.string() }),
);

export const savedFlowSchema = exact<SavedFlow>()(
	z.object({ name: z.string(), issues: z.array(flowIssueSchema) }),
);
