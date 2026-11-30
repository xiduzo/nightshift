import type { DecisionInput, ValueInput } from "@nightshift/agents/types";
import type {
	CapabilityQuery,
	ExecInput,
	OfferedSessionInput,
	ReadFileInput,
	RunRef,
	SessionInput,
	ToolCallInput,
	WebRequestInput,
} from "@nightshift/engine";
import {
	agentHarnessSchema,
	deciderNameSchema,
	effortSchema,
	MAX_REPORT_BYTES,
	MAX_WEB_REQUEST_BYTES,
	modelAddressSchema,
	permissionModeSchema,
	secretNameSchema,
	WEB_REQUEST_METHODS,
} from "@nightshift/flows";
import { z } from "zod";
import { exact, type RefusalCode, refusalCodeSchema } from "../procedure";
import { type SecretMove, secretMoveSchema } from "../secrets";

export type WorkFor = {
	spaceId: string;
	projectId: string;
	personId: string;
	runId: string | null;
};

export type WorkCall =
	| { kind: "capabilities"; query: CapabilityQuery }
	| { kind: "worktree"; run: RunRef }
	| { kind: "restoreWorktree"; run: RunRef; cwd: string }
	| { kind: "runFolder"; run: RunRef }
	| {
			kind: "itemBranch";
			cwd: string;
			name: string;
			base: string | null;
			fallback: string;
	  }
	| { kind: "handOff"; cwd: string; runBranch: string }
	| { kind: "receiveHandOff"; run: RunRef; branch: string; commit: string }
	| { kind: "snapshotWorktree"; cwd: string }
	| { kind: "worktreeChanges"; cwd: string; from: string }
	| {
			kind: "session";
			input: Omit<SessionInput, "signal"> | Omit<OfferedSessionInput, "signal">;
	  }
	| { kind: "exec"; input: Omit<ExecInput, "signal"> }
	| { kind: "callTool"; input: Omit<ToolCallInput, "signal"> }
	| { kind: "request"; input: Omit<WebRequestInput, "signal"> }
	| { kind: "readFile"; input: Omit<ReadFileInput, "signal"> }
	| {
			kind: "decide";
			input: Omit<DecisionInput, "signal"> | Omit<ValueInput, "signal">;
	  }
	| SecretCall;

export type SecretCall = { kind: "secret"; name: string; move: SecretMove };

export type WorkRequest = WorkFor & { call: WorkCall };

export const WORK_KINDS = [
	"capabilities",
	"worktree",
	"restoreWorktree",
	"runFolder",
	"itemBranch",
	"handOff",
	"receiveHandOff",
	"snapshotWorktree",
	"worktreeChanges",
	"session",
	"exec",
	"callTool",
	"decide",
	"request",
	"readFile",
] as const satisfies readonly WorkCall["kind"][];

export const workRequestSchema = z.object({
	spaceId: z.string().min(1),
	projectId: z.string().min(1),
	personId: z.string().min(1),
	runId: z.string().min(1).nullable(),
	call: z.looseObject({ kind: z.enum(WORK_KINDS) }),
});

export const secretRequestSchema = z.object({
	spaceId: z.literal(""),
	projectId: z.literal(""),
	personId: z.string().min(1),
	runId: z.null(),
	call: z.object({
		kind: z.literal("secret"),
		name: secretNameSchema,
		move: secretMoveSchema,
	}),
});

export const UNREADABLE_REQUEST =
	"This device cannot read that request. Update Night Shift on both computers.";

export type WorkReply =
	| { kind: "item"; item: unknown }
	| { kind: "result"; value: unknown }
	| { kind: "error"; message: string; code?: RefusalCode; offline?: boolean };

export const workReplySchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("item"), item: z.unknown() }),
	z.object({ kind: z.literal("result"), value: z.unknown() }),
	z.object({
		kind: z.literal("error"),
		message: z.string(),
		code: refusalCodeSchema.optional(),
		offline: z.boolean().optional(),
	}),
]);

export type WorkRelay = {
	call(
		deviceId: string,
		request: WorkRequest,
		signal?: AbortSignal,
		stop?: AbortSignal,
	): AsyncIterable<WorkReply>;
	stops?: true;
	online(deviceId: string, spaceId: string): boolean | Promise<boolean>;
};

export type WorkDelivery =
	| { kind: "call"; id: string; request: WorkRequest }
	| { kind: "cancel"; id: string };

const capabilityQuerySchema = z.object({
	programs: z.array(z.string()).readonly().optional(),
	profiles: z.array(z.string()).readonly().optional(),
	addresses: z
		.array(
			z.object({ decider: deciderNameSchema, address: modelAddressSchema }),
		)
		.readonly()
		.optional(),
});

const runRefSchema = z.object({
	id: z.string(),
	projectId: z.string(),
	baseRef: z.string().optional(),
	author: z.object({ name: z.string(), email: z.string() }).optional(),
});

const stepReportSchema = z.union([
	z.boolean(),
	z.object({
		outcomes: z
			.array(z.object({ name: z.string(), description: z.string().optional() }))
			.optional(),
		output: z.record(z.string(), z.unknown()).optional(),
		outcome: z.boolean().optional(),
		learnings: z.boolean().optional(),
		ask: z
			.object({ outcome: z.string(), choices: z.array(z.string()) })
			.optional(),
	}),
]);

const stepRunSchema = z.object({
	spaceId: z.string(),
	projectId: z.string(),
	runId: z.string(),
});

const sessionFields = {
	cwd: z.string(),
	prompt: z.string(),
	resumeSessionId: z.string().optional(),
	stepReport: stepReportSchema.optional(),
	artifacts: z.object({ runId: z.string(), stepId: z.string() }).optional(),
	files: z
		.array(
			z.object({
				name: z.string(),
				mediaType: z.string(),
				content: z.base64(),
			}),
		)
		.optional(),
	knowledge: z
		.object({ projectId: z.string(), always: z.boolean().optional() })
		.optional(),
	knowledgeOnly: z
		.object({ projectId: z.string(), folders: z.array(z.string()) })
		.optional(),
	knowledgeAt: z.object({ flow: z.string(), node: z.string() }).optional(),
	maxTurns: z.number().int().positive().optional(),
	maxBudgetUsd: z.number().positive().optional(),
	underOffer: z.literal(true).optional(),
	run: stepRunSchema.optional(),
};

const sessionInputSchema = z.object({
	...sessionFields,
	harness: agentHarnessSchema,
	model: z.string(),
	permissionMode: permissionModeSchema,
	effort: effortSchema.optional(),
	clis: z.array(z.string()).optional(),
	connections: z.array(z.string()).optional(),
});

const offeredSessionInputSchema = z.object({
	...sessionFields,
	offered: z.object({
		profile: z.string(),
		permissionMode: permissionModeSchema.optional(),
	}),
});

const decideInputSchema = z.union([
	z.object({
		decider: deciderNameSchema,
		prompt: z.string(),
		labels: z.array(
			z.object({ name: z.string(), description: z.string().optional() }),
		),
		model: z.string().optional(),
		address: modelAddressSchema.optional(),
		run: stepRunSchema.optional(),
	}),
	z.object({
		decider: deciderNameSchema,
		prompt: z.string(),
		output: z.record(z.string(), z.unknown()),
		model: z.string().optional(),
		address: modelAddressSchema.optional(),
		run: stepRunSchema.optional(),
	}),
]);

const requestTextSchema = z
	.array(
		z.union([
			z.object({ text: z.string() }),
			z.object({
				secret: secretNameSchema,
				escape: z.literal("json").optional(),
			}),
		]),
	)
	.readonly();

const requestFieldsSchema = z
	.array(z.object({ name: z.string(), value: requestTextSchema }))
	.readonly();

const webRequestInputSchema = z.object({
	method: z.enum(WEB_REQUEST_METHODS),
	url: requestTextSchema,
	query: requestFieldsSchema.optional(),
	headers: requestFieldsSchema.optional(),
	body: z
		.discriminatedUnion("kind", [
			z.object({
				kind: z.literal("text"),
				contentType: z.string(),
				text: requestTextSchema,
			}),
			z.object({ kind: z.literal("form"), fields: requestFieldsSchema }),
		])
		.optional(),
	timeoutMs: z.number().int().positive(),
	maxBytes: z.number().int().positive().max(MAX_WEB_REQUEST_BYTES),
	run: stepRunSchema.optional(),
});

const workCallSchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("capabilities"), query: capabilityQuerySchema }),
	z.object({ kind: z.literal("worktree"), run: runRefSchema }),
	z.object({
		kind: z.literal("restoreWorktree"),
		run: runRefSchema,
		cwd: z.string(),
	}),
	z.object({ kind: z.literal("runFolder"), run: runRefSchema }),
	z.object({
		kind: z.literal("itemBranch"),
		cwd: z.string(),
		name: z.string(),
		base: z.string().nullable(),
		fallback: z.string(),
	}),
	z.object({
		kind: z.literal("handOff"),
		cwd: z.string(),
		runBranch: z.string(),
	}),
	z.object({
		kind: z.literal("receiveHandOff"),
		run: runRefSchema,
		branch: z.string(),
		commit: z.string(),
	}),
	z.object({ kind: z.literal("snapshotWorktree"), cwd: z.string() }),
	z.object({
		kind: z.literal("worktreeChanges"),
		cwd: z.string(),
		from: z.string(),
	}),
	z.object({
		kind: z.literal("session"),
		input: z.union([sessionInputSchema, offeredSessionInputSchema]),
	}),
	z.object({
		kind: z.literal("exec"),
		input: z.object({
			command: z.string(),
			cwd: z.string(),
			env: z.record(z.string(), z.string()).optional(),
			secrets: z.array(z.string()).optional(),
			outputFile: z.boolean().optional(),
			knowledge: z.object({ projectId: z.string() }).optional(),
			artifacts: z.object({ runId: z.string(), stepId: z.string() }).optional(),
			pid: z.boolean().optional(),
			run: stepRunSchema.optional(),
		}),
	}),
	z.object({
		kind: z.literal("callTool"),
		input: z.object({
			connection: z.string(),
			tool: z.string(),
			arguments: z.record(z.string(), z.json()),
			run: stepRunSchema.optional(),
		}),
	}),
	z.object({ kind: z.literal("decide"), input: decideInputSchema }),
	z.object({ kind: z.literal("request"), input: webRequestInputSchema }),
	z.object({
		kind: z.literal("readFile"),
		input: z.object({
			cwd: z.string(),
			path: z.string(),
			maxBytes: z.number().int().positive().max(MAX_REPORT_BYTES),
		}),
	}),
	secretRequestSchema.shape.call,
]);

const workRequestViewSchema = exact<WorkRequest>()(
	z.object({
		spaceId: z.string(),
		projectId: z.string(),
		personId: z.string(),
		runId: z.string().nullable(),
		call: workCallSchema,
	}),
);

export const workDeliverySchema = exact<WorkDelivery>()(
	z.discriminatedUnion("kind", [
		z.object({
			kind: z.literal("call"),
			id: z.string(),
			request: workRequestViewSchema,
		}),
		z.object({ kind: z.literal("cancel"), id: z.string() }),
	]),
);
