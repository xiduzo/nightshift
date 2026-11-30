import type { Permissions } from "@nightshift/auth";
import {
	type AnswerFile,
	answerFilesSchema,
	type JsonValue,
	labelSchema,
} from "@nightshift/flows";
import { z } from "zod";

export const COMMAND_KINDS = [
	"gate.resolve",
	"signal.send",
	"run.stop",
	"run.move",
	"run.resume",
	"lease.release",
	"run.useful",
] as const;

export type RunCommandKind = (typeof COMMAND_KINDS)[number];

type AnswerVia = "web" | "phone" | "lock_screen" | "_OTHER";

export type RunActionRequest =
	| { kind: "stop"; when?: "now" | "after-step" | "cancel-after-step" }
	| {
			kind: "answer";
			stepId: string;
			choice: string;
			note?: string;
			data?: JsonValue;
			files?: AnswerFile[];
			via?: AnswerVia;
	  }
	| { kind: "useful"; useful: boolean }
	| { kind: "signal"; name: string }
	| { kind: "move"; to: string }
	| { kind: "release-lease"; name: string }
	| { kind: "resume"; prompt?: string }
	| { kind: "restart"; stepId?: string; prompt?: string }
	| {
			kind: "rerun";
			nodeId: string;
			stepId?: string;
			prompt?: string;
			fresh?: boolean;
	  }
	| { kind: "take-over" };

export type RunActionKind = RunActionRequest["kind"];

const COMMAND_OF = {
	stop: "run.stop",
	answer: "gate.resolve",
	useful: "run.useful",
	signal: "signal.send",
	move: "run.move",
	"release-lease": "lease.release",
	resume: "run.resume",
	restart: null,
	rerun: null,
	"take-over": null,
} as const satisfies Record<RunActionKind, RunCommandKind | null>;

const NEEDS: Record<RunActionKind, Permissions> = {
	stop: { run: ["stop"] },
	answer: { gate: ["resolve"] },
	useful: { run: ["stop"] },
	signal: { signal: ["send"] },
	move: { run: ["move"] },
	"release-lease": { run: ["stop"] },
	resume: { run: ["resume"] },
	restart: { run: ["stop", "resume"] },
	rerun: { run: ["resume"] },
	"take-over": { run: ["resume"] },
};

const ACTION_OF = Object.fromEntries(
	Object.entries(COMMAND_OF).flatMap(([action, kind]) =>
		kind === null ? [] : [[kind, action]],
	),
) as Record<RunCommandKind, RunActionKind>;

export type RunCommandInput = {
	[A in RunActionKind]: (typeof COMMAND_OF)[A] extends infer K extends
		RunCommandKind
		? {
				kind: K;
				payload: Omit<Extract<RunActionRequest, { kind: A }>, "kind">;
			}
		: never;
}[RunActionKind];

type PayloadOf<K extends RunCommandKind> = Extract<
	RunCommandInput,
	{ kind: K }
>["payload"];

function isCommandKind(kind: string): kind is RunCommandKind {
	return kind in ACTION_OF;
}

export function permissionOf(
	kind: RunActionKind | RunCommandKind,
): Permissions {
	return NEEDS[isCommandKind(kind) ? ACTION_OF[kind] : kind];
}

export function commandOf(request: RunActionRequest): RunCommandInput | null {
	const kind = COMMAND_OF[request.kind];
	if (kind === null) return null;
	const { kind: _, ...fields } = request;
	const payload = Object.fromEntries(
		Object.entries(fields).filter(([, value]) => value !== undefined),
	);
	return { kind, payload } as RunCommandInput;
}

export function requestOf(
	action: RunActionRequest | RunCommandInput,
): RunActionRequest {
	if (!isCommandKind(action.kind)) return action as RunActionRequest;
	const { kind, payload } = action as RunCommandInput;
	return { kind: ACTION_OF[kind], ...payload } as RunActionRequest;
}

const payloads: { [K in RunCommandKind]: z.ZodType<PayloadOf<K>> } = {
	"gate.resolve": z.object({
		stepId: z.string().min(1),
		choice: z.string().min(1),
		note: z.string().optional(),
		data: z.json().optional(),
		files: answerFilesSchema.optional(),
		via: z.enum(["web", "phone", "lock_screen", "_OTHER"]).optional(),
	}),
	"signal.send": z.object({ name: labelSchema }),
	"run.stop": z.object({
		when: z.enum(["now", "after-step", "cancel-after-step"]).optional(),
	}),
	"run.move": z.object({ to: z.string().min(1).max(64) }),
	"run.resume": z.object({ prompt: z.string().min(1).optional() }),
	"lease.release": z.object({ name: z.string().min(1).max(500) }),
	"run.useful": z.object({ useful: z.boolean() }),
};

export function runCommandSchema<F extends z.ZodRawShape>(fields: F) {
	return z.discriminatedUnion("kind", [
		z.object({
			...fields,
			kind: z.literal("gate.resolve"),
			payload: payloads["gate.resolve"],
		}),
		z.object({
			...fields,
			kind: z.literal("signal.send"),
			payload: payloads["signal.send"],
		}),
		z.object({
			...fields,
			kind: z.literal("run.stop"),
			payload: payloads["run.stop"],
		}),
		z.object({
			...fields,
			kind: z.literal("run.move"),
			payload: payloads["run.move"],
		}),
		z.object({
			...fields,
			kind: z.literal("run.resume"),
			payload: payloads["run.resume"],
		}),
		z.object({
			...fields,
			kind: z.literal("lease.release"),
			payload: payloads["lease.release"],
		}),
		z.object({
			...fields,
			kind: z.literal("run.useful"),
			payload: payloads["run.useful"],
		}),
	]);
}
