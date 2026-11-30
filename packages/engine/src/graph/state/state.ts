import { withLangGraph } from "@langchain/langgraph/zod";
import { type JsonValue, outcomeColorSchema } from "@nightshift/flows";
import { z } from "zod";
import {
	type GateChoice,
	type GateDeadline,
	type GateVia,
	RUN_END_REASONS,
	type RunEndReason,
	type StepOutcome,
	type StepOutputs,
	type TranscriptEntry,
	type WaitReason,
} from "../../log";

function mergedRecord<V>() {
	const schema = z.record(z.string(), z.any());
	return withLangGraph(schema, {
		reducer: {
			schema,
			fn: (a: Record<string, V>, b: Record<string, V>) => ({ ...a, ...b }),
		},
		default: () => ({}) as Record<string, V>,
	});
}

const waitReasonSchema = z.enum([
	"usage-limit",
	"network",
	"duration",
	"time",
	"command",
	"signal",
	"any",
	"url",
	"device-offline",
	"lease",
]);

const pendingWaitSchema = z.object({
	kind: z.literal("wait"),
	stepId: z.string(),
	nodeId: z.string(),
	visit: z.number(),
	reason: waitReasonSchema,
	until: z.number().nullable(),
	message: z.string(),
	streak: z.object({ count: z.number(), since: z.number() }),
	session: z.object({ harnessSessionId: z.string().nullable() }).nullable(),
	signal: z.string().optional(),
	signalData: z.json().optional(),
});
const pendingParkedSchema = z.object({
	kind: z.literal("parked"),
	stepId: z.string().nullable(),
	nodeId: z.string(),
	visit: z.number(),
	harnessSessionId: z.string().nullable(),
	openings: z.number().optional(),
	status: z.enum(["failed", "stopped"]),
	reason: z.string().nullable(),
	endReason: z.enum(RUN_END_REASONS).optional(),
	atStopTime: z.boolean().optional(),
});
const pendingGateSchema = z.object({
	kind: z.literal("gate"),
	stepId: z.string(),
	nodeId: z.string(),
	visit: z.number(),
	question: z.string(),
	choices: z.array(
		z.object({
			name: z.string(),
			description: z.string().optional(),
			color: outcomeColorSchema.optional(),
			needsNote: z.literal(true).optional(),
			impact: z.string().optional(),
		}),
	),
	outputs: z.record(z.string(), z.any()).optional(),
	answer: z.string().optional(),
	deadline: z.object({ at: z.number(), choose: z.string() }).optional(),
	climb: z.literal(true).optional(),
	form: z.record(z.string(), z.any()).optional(),
});
const pendingSchema = z.discriminatedUnion("kind", [
	pendingWaitSchema,
	pendingParkedSchema,
	pendingGateSchema,
]);
export type PendingWait = z.infer<typeof pendingWaitSchema>;
export type PendingParked = z.infer<typeof pendingParkedSchema>;
export type PendingGate = z.infer<typeof pendingGateSchema>;
export type Pending = z.infer<typeof pendingSchema>;

const endedSchema = z.object({
	status: z.literal("finished"),
	nodeId: z.string(),
	outcome: z.string(),
	reason: z.string().nullable(),
	result: z.enum(["done", "nothing-to-do", "failed"]).optional(),
	report: z.string().optional(),
});
export type Ended = z.infer<typeof endedSchema>;

export type Loop = { index: number };

export type CascadeTry = {
	tier: string;
	try: number;
	outcome: string;
	summary: string;
	pick?: string;
	confidence?: number;
	log_tail?: string;
	session_id?: string;
	data?: JsonValue;
};

export type CascadePosition = {
	tier: number;
	try: number;
	trail: CascadeTry[];
	note?: string;
};

export const RunState = z.object({
	inputs: withLangGraph(z.record(z.string(), z.any()), {
		default: () => ({}) as Record<string, JsonValue>,
	}),
	stopAt: withLangGraph(z.number().nullable(), {
		default: () => null as number | null,
	}),
	dueAt: withLangGraph(z.string(), {
		default: () => "",
	}),
	wrappingUp: withLangGraph(z.boolean(), {
		default: () => false,
	}),
	nodes: mergedRecord<StepOutputs>(),
	vars: mergedRecord<JsonValue>(),
	visits: mergedRecord<number>(),
	traversals: mergedRecord<number>(),
	loops: mergedRecord<Loop | null>(),
	cascades: mergedRecord<CascadePosition | null>(),
	pending: withLangGraph(z.record(z.string(), pendingSchema), {
		reducer: { schema: z.any(), fn: holds },
		default: () => ({}) as Held,
	}),
	ended: withLangGraph(endedSchema.nullable(), {
		default: () => null as Ended | null,
	}),
	joins: withLangGraph(z.record(z.string(), z.any()), {
		reducer: { schema: z.any(), fn: joinRounds },
		default: () => ({}) as Record<string, JoinRound>,
	}),
});
export type RunStateValues = Omit<
	z.infer<typeof RunState>,
	"pending" | "joins" | "cascades" | "dueAt"
> & {
	dueAt?: string;
	pending: Held;
	joins: Record<string, JoinRound>;
	cascades?: Record<string, CascadePosition | null>;
};
export type RunStateUpdate = Partial<
	Omit<RunStateValues, "pending" | "joins">
> & {
	pending?: PendingWrite;
	joins?: Record<string, JoinRound>;
};

export type Held = Record<string, Pending>;

export type PositionState = {
	pending?: Held;
	loops?: RunStateValues["loops"];
	visits?: RunStateValues["visits"];
};

export type PendingWrite = Pending | Record<string, Pending | null> | null;

function isPending(value: unknown): value is Pending {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { kind?: unknown }).kind === "string"
	);
}

export function heldOf(value: Held | undefined): Held {
	return value ?? {};
}

function holds(current: Held | undefined, write: PendingWrite): Held {
	if (write === null) return {};
	const next = { ...heldOf(current) };
	if (isPending(write)) {
		next[write.nodeId] = write;
		return next;
	}
	for (const [nodeId, pending] of Object.entries(write)) {
		if (pending === null) delete next[nodeId];
		else next[nodeId] = pending;
	}
	return next;
}

export type JoinRound = {
	round: number;
	arrived: { from: string; at: number }[];
	closed: boolean;
};

function joinRounds(
	current: Record<string, JoinRound>,
	write: Record<string, JoinRound>,
): Record<string, JoinRound> {
	const next = { ...current };
	for (const [joinId, round] of Object.entries(write)) {
		const now = next[joinId];
		if (!now || round.round > now.round) {
			next[joinId] = round;
			continue;
		}
		if (round.round < now.round) continue;
		const known = new Set(now.arrived.map((a) => a.from));
		next[joinId] = {
			round: now.round,
			arrived: [
				...now.arrived,
				...round.arrived.filter((a) => !known.has(a.from)),
			],
			closed: now.closed || round.closed,
		};
	}
	return next;
}

export type Parked =
	| {
			kind: "wait";
			stepId: string;
			nodeId: string;
			reason: WaitReason;
			until: number | null;
			message: string;
	  }
	| {
			kind: "gate";
			stepId: string;
			nodeId: string;
			question: string;
			choices: GateChoice[];
			deadline?: GateDeadline;
	  }
	| {
			kind: "parked";
			stepId: string | null;
			nodeId: string;
			status: "failed" | "stopped";
			reason: string | null;
			endReason?: RunEndReason;
			atStopTime?: boolean;
	  };

export type ResumeValue =
	| { kind: "hold" }
	| { kind: "wake"; early: boolean }
	| { kind: "resume" }
	| { kind: "reopen" }
	| {
			kind: "gate";
			choice: string;
			note?: string;
			byDeadline?: true;
			data?: JsonValue;
			via?: GateVia;
	  }
	| { kind: "signal"; name: string; data?: JsonValue };

export type RunEvent =
	| {
			type: "step-started";
			stepId: string;
			nodeId: string;
			visit: number;
			reopened: boolean;
	  }
	| {
			type: "step-ended";
			stepId: string;
			nodeId: string;
			visit: number;
			outcome: StepOutcome;
	  }
	| { type: "transcript"; entry: TranscriptEntry };
