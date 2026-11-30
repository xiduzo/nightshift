import {
	type Flow,
	flowNameSchema,
	flowSchema,
	type JsonValue,
	labelSchema,
	nodeIdSchema,
	type Outcome,
} from "@nightshift/flows";
import { z } from "zod";

export type TestRunRequest = {
	pinned?: Record<string, { runId: string; stepId: string }>;
	skipped?: Record<string, Outcome>;
};

const TEST_RUN_MAX_MARKS = 50;

const refIdSchema = z.string().min(1).max(64);

export const testRunRequestSchema = z
	.object({
		pinned: z
			.record(
				nodeIdSchema,
				z.object({ runId: refIdSchema, stepId: refIdSchema }),
			)
			.optional(),
		skipped: z.record(nodeIdSchema, labelSchema).optional(),
	})
	.refine(
		(test) =>
			Object.keys(test.pinned ?? {}).length +
				Object.keys(test.skipped ?? {}).length <=
			TEST_RUN_MAX_MARKS,
		{
			message: `A test run takes at most ${TEST_RUN_MAX_MARKS} pins and skips.`,
		},
	) satisfies z.ZodType<TestRunRequest>;

export type StartRunInput = {
	projectId: string;
	inputs?: Record<string, JsonValue>;
	stopAt?: number;
	baseRef?: string;
	startedBy?: string;
	deviceId?: string;
	startedFrom?: string;
} & (
	| {
			flowName: string;
			flow?: never;
			test?: TestRunRequest;
	  }
	| { flow: Flow; flowName?: never; test?: never }
);

const startFields = {
	projectId: z.string(),
	baseRef: z.string().min(1).optional(),
	stopAt: z.number().int().positive().optional(),
	inputs: z.record(z.string(), z.json()).optional(),
	deviceId: z.string().min(1).max(64).optional(),
	startedFrom: z.string().min(1).max(64).optional(),
};

export const startRunInputSchema = z.union([
	z.object({ ...startFields, flowName: flowNameSchema }),
	z.object({ ...startFields, flow: flowSchema }),
]) satisfies z.ZodType<StartRunInput>;

export const startTestInputSchema = z.object({
	...startFields,
	flowName: flowNameSchema,
	test: testRunRequestSchema,
}) satisfies z.ZodType<StartRunInput>;

export const startRunRequestSchema = z.union([
	z.object({
		...startFields,
		flowName: flowNameSchema,
		test: testRunRequestSchema.optional(),
	}),
	z.object({ ...startFields, flow: flowSchema }),
]) satisfies z.ZodType<StartRunInput>;
