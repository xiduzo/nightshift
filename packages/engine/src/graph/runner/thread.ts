import { Command, END } from "@langchain/langgraph";
import type { Database } from "@nightshift/db";
import type { Flow, JsonValue } from "@nightshift/flows";
import type { RunEnding, RunEndReason, RunRow } from "../../log";
import type { RunResult } from "../../run-status";
import { createRaces } from "../branches";
import {
	createFence,
	type Fence,
	FencedSaver,
	fencedLog,
} from "../checkpoints";
import { compileFlow } from "../compile";
import type { StepContext, StepShared } from "../context";
import { resolvePolicy } from "../policy";
import { isInterruptNode } from "../route";
import type {
	Ended,
	Parked,
	ResumeValue,
	RunEvent,
	RunStateUpdate,
	RunStateValues,
} from "../state";

export type RunGraph = ReturnType<ReturnType<typeof compileFlow>["compile"]>;

export type StreamInput = Parameters<RunGraph["stream"]>[0];

export type ThreadDeps = {
	shared: StepShared;
	db: Database;
	flowOf(row: RunRow): Flow;
	calledFlowsOf(row: RunRow): Record<string, Flow>;
};

export type Interrupt = { id: string; value: Parked };

export type ThreadState =
	| { kind: "interrupted"; value: Parked; interrupts: Interrupt[] }
	| { kind: "pending"; next: string[] }
	| { kind: "ended"; ended: Ended | null }
	| { kind: "fresh" };

export type ThreadSnapshot = {
	state: ThreadState;
	values: Partial<RunStateValues>;
	hasCheckpoint: boolean;
	hasTasks: boolean;
	endedTasks: string[];
	answered: Interrupt[];
};

export type DriveOutcome =
	| { kind: "parked"; parked: Parked; interrupts: Parked[] }
	| { kind: "ended"; ended: Ended }
	| { kind: "fenced" };

export type Thread = {
	readonly runId: string;
	readonly ctx: StepContext;
	readonly graph: RunGraph;
	readonly fence: Fence;
	readonly saver: FencedSaver;
	drive(
		input: StreamInput,
		options: {
			controller: AbortController;
			onEvent?(event: RunEvent): void;
			shouldYield?(): boolean;
		},
	): Promise<DriveOutcome>;
	state(): Promise<ThreadState>;
	snapshot(): Promise<ThreadSnapshot>;
	clearTasks(): Promise<void>;
	prune(): Promise<void>;
};

const configOf = (runId: string) => ({ configurable: { thread_id: runId } });

export function openThread(row: RunRow, deps: ThreadDeps): Thread {
	const runId = row.id;
	const flow = deps.flowOf(row);
	const fence = createFence(runId);
	let controller = new AbortController();
	const { shared } = deps;
	const ctx: StepContext = {
		...shared,
		log: fencedLog(shared.log, fence),
		run: row,
		flow,
		flowName: row.flowName ?? row.title,
		flows: deps.calledFlowsOf(row),
		callPath: [],
		policy: () => resolvePolicy(flow.policy, shared.settings().policy),
		signal: () => controller.signal,
		drive: () => controller.signal,
		races: createRaces(),
	};
	const saver = new FencedSaver(deps.db, fence);
	const graph = compileFlow(flow, ctx).compile({ checkpointer: saver });

	async function snapshot(): Promise<ThreadSnapshot> {
		const latest = await graph.getState(configOf(runId));
		const values = latest.values as Partial<RunStateValues>;
		const hasCheckpoint =
			latest.config?.configurable?.checkpoint_id !== undefined;
		return {
			state: stateOf(latest, values, hasCheckpoint),
			values,
			hasCheckpoint,
			hasTasks: latest.tasks.length > 0,
			endedTasks: latest.tasks
				.filter((task) => task.result !== undefined && !task.interrupts.length)
				.map((task) => task.name),
			answered: interruptsOf(latest, true),
		};
	}

	return {
		runId,
		ctx,
		graph,
		fence,
		saver,
		drive(input, options) {
			controller = options.controller;
			return driveGraph(graph, runId, input, {
				fence,
				...(options.onEvent ? { onEvent: options.onEvent } : {}),
				...(options.shouldYield ? { shouldYield: options.shouldYield } : {}),
			});
		},
		state: async () => (await snapshot()).state,
		snapshot,
		async clearTasks() {
			await graph.updateState(configOf(runId), null, END);
		},
		prune: () => saver.pruneThread(runId),
	};
}

type GraphSnapshot = Awaited<ReturnType<RunGraph["getState"]>>;

function stateOf(
	snapshot: GraphSnapshot,
	values: Partial<RunStateValues>,
	hasCheckpoint: boolean,
): ThreadState {
	const interrupts = interruptsOf(snapshot, false);
	const [interrupt] = interrupts;
	if (interrupt) {
		return { kind: "interrupted", value: interrupt.value, interrupts };
	}
	const next =
		snapshot.next.length > 0
			? snapshot.next
			: snapshot.tasks.map((task) => task.name);
	if (next.length > 0) return { kind: "pending", next: [...next] };
	if (!hasCheckpoint) return { kind: "fresh" };
	return { kind: "ended", ended: values.ended ?? null };
}

function interruptsOf(snapshot: GraphSnapshot, answered: boolean): Interrupt[] {
	return snapshot.tasks
		.flatMap((task) =>
			(task.result !== undefined) === answered ? task.interrupts : [],
		)
		.filter((i) => i.value !== undefined && i.id !== undefined)
		.map((i) => ({ id: i.id as string, value: i.value as Parked }));
}

export const HOLD: ResumeValue = { kind: "hold" };

export async function driveGraph(
	graph: RunGraph,
	runId: string,
	input: StreamInput,
	options: {
		fence: Fence;
		onEvent?(event: RunEvent): void;
		shouldYield?(): boolean;
	},
): Promise<DriveOutcome> {
	const { fence, onEvent, shouldYield } = options;
	try {
		let next = input;
		for (let holding = false; ; holding = true) {
			const round = await streamRound(graph, runId, next, onEvent);
			if (fence.closed) return { kind: "fenced" };
			const { interrupts } = round;
			const parked = interrupts.find((i) => i.kind === "parked");
			const last = parked ?? interrupts[interrupts.length - 1];
			if (last) {
				const latest = await graph.getState(configOf(runId));
				const held = interruptsOf(latest, false);
				const blocked =
					round.blocked ||
					latest.tasks.some(
						(task) => task.result !== undefined && held.length > 0,
					);
				if (
					parked ||
					!blocked ||
					(holding && !round.moved) ||
					shouldYield?.()
				) {
					return { kind: "parked", parked: last, interrupts };
				}
				next = new Command({
					resume: Object.fromEntries(held.map(({ id }) => [id, HOLD])),
				});
				continue;
			}
			const latest = await graph.getState(configOf(runId));
			const ended = (latest.values as Partial<RunStateValues>).ended;
			if (!ended) {
				throw new Error("The graph stopped without an end or an interrupt.");
			}
			if (fence.closed) return { kind: "fenced" };
			return { kind: "ended", ended };
		}
	} catch (error) {
		if (fence.closed) return { kind: "fenced" };
		throw error;
	}
}

type Round = {
	interrupts: Parked[];
	moved: boolean;
	blocked: boolean;
};

async function streamRound(
	graph: RunGraph,
	runId: string,
	input: StreamInput,
	onEvent: ((event: RunEvent) => void) | undefined,
): Promise<Round> {
	const stream = await graph.stream(input, {
		...configOf(runId),
		streamMode: ["updates", "custom", "tasks", "checkpoints"],
		subgraphs: true,
		durability: "sync",
		recursionLimit: Number.MAX_SAFE_INTEGER,
	});
	const interrupts: Parked[] = [];
	let moved = false;
	const steps = new Map<string, { interrupted: boolean; moved: boolean }>();
	for await (const chunk of stream) {
		const [namespace, mode, data] = chunk as [string[], string, unknown];
		const key = namespace.join("|");
		if (mode === "custom") {
			onEvent?.(data as RunEvent);
			continue;
		}
		if (mode === "checkpoints") {
			steps.set(key, { interrupted: false, moved: false });
			continue;
		}
		if (mode === "tasks") {
			const task = data as {
				name: string;
				result?: unknown;
				error?: unknown;
				interrupts?: unknown[];
			};
			if (!("result" in task)) continue;
			const step = steps.get(key) ?? { interrupted: false, moved: false };
			steps.set(key, step);
			if ((task.interrupts?.length ?? 0) > 0) step.interrupted = true;
			else if (!task.error && !isInterruptNode(task.name)) {
				step.moved = true;
				moved = true;
			}
			continue;
		}
		if (namespace.length > 0) continue;
		const root = (data as Record<string, unknown>).__interrupt__ as
			| { value: Parked }[]
			| undefined;
		for (const each of root ?? []) interrupts.push(each.value);
	}
	const blocked = [...steps.values()].some((s) => s.interrupted && s.moved);
	return { interrupts, moved, blocked };
}

export function endingOf(outcome: DriveOutcome): {
	status: RunEnding;
	reason: string | null;
	result?: RunResult;
	endReason: RunEndReason;
	node?: string;
} | null {
	switch (outcome.kind) {
		case "ended": {
			const { reason, result } = outcome.ended;
			const failed = result === "failed";
			return {
				status: failed ? "failed" : "finished",
				reason,
				...(result !== undefined ? { result } : {}),
				endReason: failed ? "_OTHER" : "finished",
			};
		}
		case "parked": {
			const { parked } = outcome;
			if (parked.kind !== "parked") return null;
			const failedOn = parked.status === "failed" && parked.stepId !== null;
			return {
				status: parked.status,
				reason: parked.reason,
				endReason: parked.endReason ?? "_OTHER",
				...(failedOn ? { node: parked.nodeId } : {}),
			};
		}
		case "fenced":
			return null;
	}
}

export type ThreadEntry =
	| {
			kind: "start";
			inputs: Record<string, JsonValue>;
			stopAt: number | null;
			dueAt?: string;
	  }
	| { kind: "continue"; update?: RunStateUpdate }
	| {
			kind: "resume";
			value: ResumeValue;
			update?: RunStateUpdate;
			each?: Record<string, ResumeValue>;
	  }
	| { kind: "goto"; nodeId: string; update: RunStateUpdate };

export function resumeEach(
	state: ThreadState,
	pick: (value: Parked) => ResumeValue | null,
): Record<string, ResumeValue> | null {
	if (state.kind !== "interrupted" || state.interrupts.length < 2) return null;
	const each: Record<string, ResumeValue> = {};
	let answers = 0;
	for (const { id, value } of state.interrupts) {
		const answer = pick(value);
		if (answer) answers++;
		each[id] = answer ?? HOLD;
	}
	return answers > 0 ? each : null;
}

export function inputOf(entry: ThreadEntry): StreamInput {
	switch (entry.kind) {
		case "start":
			return {
				inputs: entry.inputs,
				stopAt: entry.stopAt,
				dueAt: entry.dueAt ?? "",
			};
		case "continue":
			return entry.update ? new Command({ update: entry.update }) : null;
		case "resume":
			return new Command({
				resume: entry.each ?? entry.value,
				...(entry.update ? { update: entry.update } : {}),
			});
		case "goto":
			return new Command({
				goto: entry.nodeId,
				update: entry.update,
			}) as unknown as StreamInput;
	}
}
