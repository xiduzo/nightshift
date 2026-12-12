import {
	type Flow,
	type FlowNode,
	flowReads,
	type JsonValue,
	NODE_TYPE_LABEL,
	standInOutcomes,
	standsIn,
} from "@nightshift/flows";
import { RunRefusal } from "../../../run-status";
import type { Works } from "./service-devices";
import { PIN_MAX_BYTES, TEST_RUN_MAX_BYTES } from "./test-run";

export type KeptOutput<O = Record<string, JsonValue>> = {
	runId: string;
	stepId: string;
	endedAt: number;
	outcome: string;
	outputs: O;
};

export type EarlierStep<O = Record<string, JsonValue>> = {
	id: string;
	nodeId: string;
	top: boolean;
	startedAt: number;
	endedAt: number | null;
	outcome: string | null;
	outputs: O;
	stoodIn: boolean;
	keptFrom: { runId: string; stepId: string; endedAt: number } | null;
	answers: readonly { byPerson: boolean }[];
	answerFiles: boolean;
	copyStart: string | null;
};

export type EarlierRun<O = Record<string, JsonValue>> = {
	id: string;
	flow: Flow;
	inputs: Record<string, JsonValue>;
	steps: readonly EarlierStep<O>[];
};

export type NewestFlow = {
	flow: Flow;
	inputs: Record<string, JsonValue>;
};

export type KeptChain<O = Record<string, JsonValue>> = {
	kept: { nodeId: string; output: KeptOutput<O> }[];
	resumesAt: string[];
	why: string;
	readsCopy: boolean;
};

export const NOT_THE_SAME_INPUTS =
	"The newest flow gives this run other inputs.";
export const NOT_THE_SAME_VARIABLES = "The variables of the flow changed.";
export const NOT_THE_SAME_START = "The flow starts at another node now.";
export const KEEPS_A_VARIABLE =
	"This flow keeps a variable between runs, and its value can be another one now.";
export const VARIABLE_READS_THE_RUN =
	"A variable of this flow starts from a value of the run itself.";
export const NOTHING_LEFT = "Each step of the flow finished.";

function canonical(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonical);
	if (typeof value !== "object" || value === null) return value;
	const sorted: Record<string, unknown> = {};
	for (const key of Object.keys(value).sort()) {
		const field = (value as Record<string, unknown>)[key];
		if (field !== undefined) sorted[key] = canonical(field);
	}
	return sorted;
}

function same(a: unknown, b: unknown): boolean {
	return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function sameNode(a: FlowNode, b: FlowNode): boolean {
	const { position: _a, ...before } = a;
	const { position: _b, ...now } = b;
	return same(before, now);
}

function edgesOn(flow: Flow, from: string, outcome: string) {
	return flow.edges
		.filter((edge) => edge.from === from && edge.outcome === outcome)
		.map((edge) => ({ to: edge.to, max: edge.max ?? null }))
		.sort((a, b) => a.to.localeCompare(b.to));
}

function readsTheRun(read: { name: string; path: string[] }): boolean {
	return read.name === "run" && read.path[0] !== "flow";
}

function copyAfter<O>(
	run: EarlierRun<O>,
	step: EarlierStep<O>,
): "as-it-was" | "changed" | "not-known" {
	const recorded = run.steps
		.filter((each) => !each.stoodIn && each.copyStart !== null)
		.sort((a, b) => a.startedAt - b.startedAt);
	const first = recorded[0]?.copyStart;
	if (first === undefined || step.copyStart === null) return "not-known";
	if (step.copyStart !== first) return "changed";
	const next = recorded.find(
		(each) => each.id !== step.id && each.startedAt > step.startedAt,
	);
	if (next === undefined) return "not-known";
	return next.copyStart === first ? "as-it-was" : "changed";
}

const bytesOf = (value: unknown) =>
	Buffer.byteLength(JSON.stringify(value), "utf8");

export function keptChain<O>(
	earlier: EarlierRun<O>,
	newest: NewestFlow,
	works: Works,
): KeptChain<O> {
	const { flow } = newest;
	const none = (why: string): KeptChain<O> => ({
		kept: [],
		resumesAt: [flow.start],
		why,
		readsCopy: false,
	});
	if (earlier.flow.start !== flow.start) return none(NOT_THE_SAME_START);
	if (!same(earlier.inputs, newest.inputs)) return none(NOT_THE_SAME_INPUTS);
	if (!same(earlier.flow.variables ?? [], flow.variables ?? [])) {
		return none(NOT_THE_SAME_VARIABLES);
	}
	if ((flow.variables ?? []).some((variable) => variable.keep !== undefined)) {
		return none(KEEPS_A_VARIABLE);
	}
	const reads = flowReads(flow);
	if (reads.some((read) => "variable" in read.reader && readsTheRun(read))) {
		return none(VARIABLE_READS_THE_RUN);
	}
	const readers = new Set(
		reads.flatMap((read) =>
			"node" in read.reader && readsTheRun(read) ? [read.reader.node] : [],
		),
	);

	const kept: KeptChain<O>["kept"] = [];
	const seen = new Set<string>();
	let readsCopy = false;
	let bytes = 0;
	let at = flow.start;
	const stop = (why: string, resumesAt: string[] = [at]): KeptChain<O> => ({
		kept,
		resumesAt,
		why,
		readsCopy,
	});
	for (;;) {
		const node = flow.nodes.find((each) => each.id === at);
		const before = earlier.flow.nodes.find((each) => each.id === at);
		const name = `"${node?.label ?? at}"`;
		if (!node || !before || !sameNode(before, node)) {
			return stop(`${name} is not the same in the newest flow.`);
		}
		if (seen.has(at)) return stop(`The flow comes back to ${name}.`);
		seen.add(at);
		if (!standsIn(node)) {
			const label = NODE_TYPE_LABEL[node.type];
			return stop(
				`${name} is ${/^[AEIOU]/.test(label) ? "an" : "a"} ${label} node, and it always runs.`,
			);
		}
		if (node.type === "call") {
			return stop(`${name} runs another flow, so it runs again.`);
		}
		if (readers.has(at)) {
			return stop(
				`${name} reads a value of the run itself, and the new run has other values.`,
			);
		}
		const steps = earlier.steps.filter(
			(step) => step.top && step.nodeId === at,
		);
		const [step] = steps;
		if (!step) return stop(`${name} did not start in that run.`);
		if (steps.length > 1) return stop(`${name} ran more than one time.`);
		if (
			step.endedAt === null ||
			step.outcome === null ||
			!standInOutcomes(node).includes(step.outcome)
		) {
			return stop(`${name} did not finish in that run.`);
		}
		if (step.answers.some((answer) => !answer.byPerson)) {
			return stop(`Nobody answered ${name}, so it asks again.`);
		}
		if (step.answerFiles) {
			return stop(`An answer to ${name} had files, so it asks again.`);
		}
		const inCopy = works(node) === "worktree" && !step.stoodIn;
		const copy = inCopy ? copyAfter(earlier, step) : "as-it-was";
		if (copy === "changed") {
			return stop(
				`${name} changed files of the project, so it does its work again.`,
			);
		}
		if (copy === "not-known") {
			return stop(
				`Night Shift has no record of the files that ${name} left, so it does its work again.`,
			);
		}
		const size = bytesOf(step.outputs);
		if (size > PIN_MAX_BYTES || bytes + size > TEST_RUN_MAX_BYTES) {
			return stop(`The output of ${name} is too large to keep.`);
		}
		bytes += size;
		readsCopy ||= inCopy;
		kept.push({
			nodeId: at,
			output: {
				runId: step.keptFrom?.runId ?? earlier.id,
				stepId: step.keptFrom?.stepId ?? step.id,
				endedAt: step.keptFrom?.endedAt ?? step.endedAt,
				outcome: step.outcome,
				outputs: step.outputs,
			},
		});
		const was = edgesOn(earlier.flow, at, step.outcome);
		const now = edgesOn(flow, at, step.outcome);
		const next = now.map((edge) => edge.to);
		if (now.length === 0 && was.length === 0) return stop(NOTHING_LEFT, []);
		if (!same(was, now)) {
			return stop(`The flow goes another way after ${name} now.`, next);
		}
		if (now.length > 1) {
			return stop(`The flow splits after ${name}.`, next);
		}
		at = next[0] as string;
	}
}

export type AgainStep<O = Record<string, JsonValue>> = {
	id: string;
	nodeId: string;
	scope: unknown;
	transcriptPath: string;
	startedAt: number;
	endedAt: number | null;
	outcome: string | null;
	outputs: O;
	test?: unknown;
	keptFrom?: { runId: string; stepId: string; endedAt: number };
	gateWaits: readonly { answeredBy: string | null }[];
};

export type AgainSource<O = Record<string, JsonValue>> = {
	run: { id: string; flowName: string | null };
	state: {
		status: string;
		test: unknown;
		end: { at: number } | null;
		started: { payload: { inputs: Record<string, JsonValue> } } | null;
		worktree: { baseRef: string } | null;
		steps: ReadonlyMap<string, AgainStep<O>>;
	};
};

export const NOT_ENDED =
	"This run has not ended. Start it again when it has ended.";
export const FINISHED =
	"This run finished. To run the flow again, start a new run.";
export const NO_SAVED_FLOW =
	"This run has no saved flow. To do the work again, start a new run.";
export const NO_TEST_RUN_AGAIN =
	"A test run does not start again. Start a test run from the editor of the flow.";

const ENDED_EARLY: ReadonlySet<string> = new Set([
	"failed",
	"stopped",
	"interrupted",
]);

export function startsAgain<O>(source: AgainSource<O>): {
	flowName: string;
	endedAt: number;
} {
	const { run, state } = source;
	if (state.test !== null && state.test !== undefined) {
		throw new RunRefusal("not-now", NO_TEST_RUN_AGAIN);
	}
	if (run.flowName === null) throw new RunRefusal("not-now", NO_SAVED_FLOW);
	if (state.status === "finished") throw new RunRefusal("not-now", FINISHED);
	if (!ENDED_EARLY.has(state.status) || state.end === null) {
		throw new RunRefusal("not-now", NOT_ENDED);
	}
	return { flowName: run.flowName, endedAt: state.end.at };
}

export function givenAgain<O>(
	source: AgainSource<O>,
	flow: Pick<Flow, "inputs">,
): Record<string, JsonValue> {
	const names = new Set((flow.inputs ?? []).map((input) => input.name));
	return Object.fromEntries(
		Object.entries(source.state.started?.payload.inputs ?? {}).filter(
			([name]) => names.has(name),
		),
	);
}

export type AgainReads<O = Record<string, JsonValue>> = {
	flow: Flow;
	works: Works;
	copyStart(step: AgainStep<O>): Promise<string | null>;
	answerSteps(): Promise<readonly string[]>;
};

export type StartsAgain<O = Record<string, JsonValue>> = KeptChain<O> & {
	baseRef: string | null;
};

export async function chainAgain<O>(
	source: AgainSource<O>,
	newest: NewestFlow,
	reads: AgainReads<O>,
): Promise<StartsAgain<O>> {
	const { run, state } = source;
	const all = [...state.steps.values()];
	const stoodIn = (step: AgainStep<O>) =>
		(step.test !== undefined && step.test !== null) ||
		step.keptFrom !== undefined;
	const [answered, starts] = await Promise.all([
		reads.answerSteps(),
		Promise.all(
			all.map((step) => (stoodIn(step) ? null : reads.copyStart(step))),
		),
	]);
	const withFiles = new Set(answered);
	const chain = keptChain(
		{
			id: run.id,
			flow: reads.flow,
			inputs: state.started?.payload.inputs ?? {},
			steps: all.map((step, index) => ({
				id: step.id,
				nodeId: step.nodeId,
				top: step.scope === null || step.scope === undefined,
				startedAt: step.startedAt,
				endedAt: step.endedAt,
				outcome: step.outcome,
				outputs: step.outputs,
				stoodIn: stoodIn(step),
				keptFrom: step.keptFrom ?? null,
				answers: step.gateWaits.map((wait) => ({
					byPerson: wait.answeredBy === "person",
				})),
				answerFiles: withFiles.has(step.id),
				copyStart: starts[index] ?? null,
			})),
		},
		newest,
		reads.works,
	);
	return {
		...chain,
		baseRef: chain.readsCopy ? (state.worktree?.baseRef ?? null) : null,
	};
}
