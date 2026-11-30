import {
	type Flow,
	type FlowNode,
	standInOutcomes,
	standsIn,
} from "@nightshift/flows";
import type { RunDetail, StepSummary } from "../types";

export type NodeSample = {
	runId: string;
	stepId: string;
	endedAt: number | null;
	outcome: string | null;
	outputs: StepSummary["outputs"];
	inputs: RunDetail["inputs"];
	changed: boolean;
	test?: StepSummary["test"];
};

export type SampleRun = Pick<
	RunDetail,
	"id" | "createdAt" | "flow" | "inputs" | "steps"
>;

export function nodeSamples(
	runs: readonly SampleRun[],
	flow: Pick<Flow, "nodes">,
): Map<string, NodeSample> {
	const draft = new Map(flow.nodes.map((node) => [node.id, node]));
	const samples = new Map<string, NodeSample>();
	const newestFirst = [...runs].sort((a, b) => b.createdAt - a.createdAt);
	for (const run of newestFirst) {
		const ran = new Map(run.flow.nodes.map((node) => [node.id, node]));
		for (const step of newestSteps(run.steps).values()) {
			const node = draft.get(step.nodeId);
			if (
				node === undefined ||
				node.type !== step.nodeType ||
				samples.has(node.id)
			)
				continue;
			samples.set(node.id, sampleOf(run, step, node, ran.get(node.id)));
		}
	}
	return samples;
}

export type PinRef = { runId: string; stepId: string };

export function pinnedSamples(
	runs: readonly SampleRun[],
	pins: Readonly<Record<string, PinRef>>,
	flow: Pick<Flow, "nodes">,
): Map<string, NodeSample> {
	const byId = new Map(runs.map((run) => [run.id, run]));
	const samples = new Map<string, NodeSample>();
	for (const node of flow.nodes) {
		const pin = Object.hasOwn(pins, node.id) ? pins[node.id] : undefined;
		const run = pin && byId.get(pin.runId);
		const step = run?.steps.find((candidate) => candidate.id === pin?.stepId);
		if (!run || !step) continue;
		const ran = run.flow.nodes.find((candidate) => candidate.id === node.id);
		samples.set(node.id, sampleOf(run, step, node, ran));
	}
	return samples;
}

export function pinProblem(
	node: FlowNode,
	sample: NodeSample | undefined,
): string | null {
	if (!standsIn(node)) return "A test run always runs this node.";
	if (sample === undefined) return "Run the flow first. Then pin its output.";
	if (sample.endedAt === null) return "Its step runs now.";
	if (sample.test === "skipped") return "It was skipped in that run.";
	if (sample.outcome === null || UNFINISHED.has(sample.outcome))
		return "Its step did not finish in that run.";
	if (!standInOutcomes(node).includes(sample.outcome))
		return `It has no outcome "${sample.outcome}" now.`;
	return null;
}

const UNFINISHED: ReadonlySet<string> = new Set([
	"error",
	"stopped",
	"interrupted",
]);

function sampleOf(
	run: SampleRun,
	step: StepSummary,
	node: FlowNode,
	ran: FlowNode | undefined,
): NodeSample {
	return {
		runId: run.id,
		stepId: step.id,
		endedAt: step.endedAt,
		outcome: step.outcome,
		outputs: step.outputs,
		inputs: run.inputs,
		changed: nodeChanged(ran, node),
		...(step.test ? { test: step.test } : {}),
	};
}

function newestSteps(steps: readonly StepSummary[]): Map<string, StepSummary> {
	const newest = new Map<string, StepSummary>();
	for (const step of steps) {
		if (step.scope !== null) continue;
		const seen = newest.get(step.nodeId);
		if (
			seen === undefined ||
			step.startedAt > seen.startedAt ||
			(step.startedAt === seen.startedAt && step.visit > seen.visit)
		)
			newest.set(step.nodeId, step);
	}
	return newest;
}

function nodeChanged(ran: FlowNode | undefined, node: FlowNode): boolean {
	if (ran === undefined) return true;
	const { position: _ranAt, ...was } = ran;
	const { position: _nodeAt, ...now } = node;
	return !sameJson(was, now);
}

function sameJson(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
			return false;
		return a.every((item, index) => sameJson(item, b[index]));
	}
	const left = a as Record<string, unknown>;
	const right = b as Record<string, unknown>;
	const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
	for (const key of keys) {
		if (!sameJson(left[key], right[key])) return false;
	}
	return true;
}
