import { type AgentHarnessName, isCustomHarness } from "@nightshift/flows";
import { UNREADABLE_REQUEST, type WorkCall } from "../../../contract";

type Session = Extract<WorkCall, { kind: "session" }>["input"];
export type OfferedInput = Extract<Session, { offered: unknown }>;
type Resolved = Exclude<Session, { offered: unknown }>;
type Input<K extends WorkCall["kind"]> = Extract<
	WorkCall,
	{ kind: K; input: unknown }
>["input"];

type Fields<T> = Record<keyof Required<T>, "walker" | "device">;

const OFFERED_FIELDS = {
	cwd: "walker",
	prompt: "walker",
	resumeSessionId: "walker",
	stepReport: "walker",
	artifacts: "walker",
	files: "walker",
	knowledge: "walker",
	knowledgeOnly: "walker",
	knowledgeAt: "walker",
	maxTurns: "walker",
	maxBudgetUsd: "walker",
	offered: "device",
	underOffer: "device",
	run: "device",
} as const satisfies Fields<OfferedInput>;

const SESSION_FIELDS = {
	cwd: "walker",
	prompt: "walker",
	resumeSessionId: "walker",
	stepReport: "walker",
	artifacts: "walker",
	files: "walker",
	knowledge: "walker",
	knowledgeOnly: "walker",
	knowledgeAt: "walker",
	maxTurns: "walker",
	maxBudgetUsd: "walker",
	harness: "walker",
	model: "walker",
	permissionMode: "walker",
	effort: "walker",
	clis: "walker",
	connections: "walker",
	underOffer: "walker",
	run: "device",
} as const satisfies Fields<Resolved>;

const EXEC_FIELDS = {
	command: "walker",
	cwd: "walker",
	env: "walker",
	secrets: "walker",
	outputFile: "walker",
	knowledge: "walker",
	artifacts: "walker",
	pid: "walker",
	run: "device",
} as const satisfies Fields<Input<"exec">>;

const TOOL_FIELDS = {
	connection: "walker",
	tool: "walker",
	arguments: "walker",
	run: "device",
} as const satisfies Fields<Input<"callTool">>;

const REQUEST_FIELDS = {
	method: "walker",
	url: "walker",
	query: "walker",
	headers: "walker",
	body: "walker",
	timeoutMs: "walker",
	maxBytes: "walker",
	run: "device",
} as const satisfies Fields<Input<"request">>;

type WalkerField<F> = {
	[K in keyof F]: F[K] extends "walker" ? K : never;
}[keyof F];

function fromWalker<T extends object, F extends Fields<T>>(
	input: T,
	fields: F,
): Pick<T, WalkerField<F> & keyof T> {
	const taken: Partial<T> = {};
	for (const key of Object.keys(fields) as (keyof T & keyof F)[]) {
		if (fields[key] === "walker" && input[key] !== undefined) {
			taken[key] = input[key];
		}
	}
	return taken as Pick<T, WalkerField<F> & keyof T>;
}

export function offeredInput(input: OfferedInput) {
	return fromWalker(input, OFFERED_FIELDS);
}

export function declaredCall(call: WorkCall): WorkCall {
	switch (call.kind) {
		case "session":
			return "offered" in call.input
				? call
				: { kind: call.kind, input: fromWalker(call.input, SESSION_FIELDS) };
		case "exec":
			return { kind: call.kind, input: fromWalker(call.input, EXEC_FIELDS) };
		case "callTool":
			return { kind: call.kind, input: fromWalker(call.input, TOOL_FIELDS) };
		case "request":
			return { kind: call.kind, input: fromWalker(call.input, REQUEST_FIELDS) };
		default:
			return call;
	}
}

export function sessionRefusal(
	input: Pick<OfferedInput, "resumeSessionId" | "maxTurns" | "maxBudgetUsd">,
	harness: AgentHarnessName,
): string | null {
	const { resumeSessionId: id, maxTurns, maxBudgetUsd } = input;
	if (maxTurns !== undefined && !(Number.isInteger(maxTurns) && maxTurns > 0)) {
		return UNREADABLE_REQUEST;
	}
	if (
		maxBudgetUsd !== undefined &&
		!(Number.isFinite(maxBudgetUsd) && maxBudgetUsd >= 0)
	) {
		return UNREADABLE_REQUEST;
	}
	if (id === undefined) return null;
	const named =
		typeof id === "string" && (isCustomHarness(harness) || !id.startsWith("-"));
	return named ? null : "That is not the id of a session.";
}
