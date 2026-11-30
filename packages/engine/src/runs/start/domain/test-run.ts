import {
	type Flow,
	type FlowNodeType,
	NODE_TYPE_LABEL,
	type Outcome,
	standInOutcomes,
	standsIn,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { StartRunInput, TestRunRequest } from "../../../contract";

export const PIN_MAX_BYTES = 1024 * 1024;

export const TEST_RUN_MAX_BYTES = 4 * PIN_MAX_BYTES;

export const PINS_TOO_LARGE =
	"These pinned outputs are too large together. Pin fewer nodes or a smaller output.";

export const TEST_RUN_FROM_EDITOR =
	"A test run starts only from the editor of a saved flow.";

export type PinnedOutput = {
	runId: string;
	stepId: string;
	endedAt: number;
	outcome: string;
	outputs: Record<string, unknown>;
};

export type TestRunMarks<P extends PinnedOutput = PinnedOutput> = {
	pinned: Record<string, P>;
	skipped: Record<string, Outcome>;
};

export type PinStep<P extends PinnedOutput = PinnedOutput> = {
	id: string;
	nodeId: string;
	nodeType: FlowNodeType;
	scope: unknown;
	endedAt: number | null;
	outcome: P["outcome"] | null;
	outputs: P["outputs"];
	test?: "pinned" | "skipped" | null;
};

export type PinSource<P extends PinnedOutput = PinnedOutput> = {
	run: { projectId: string; spaceId: string };
	state: {
		test: { pinned: Record<string, P> } | null;
		steps: ReadonlyMap<string, PinStep<P>>;
	};
};

export class PinNotHereError extends Refusal {
	constructor(
		kind: "invalid" | "conflict",
		message: string,
		readonly nodeId: string,
	) {
		super(kind, message);
		this.name = "PinNotHereError";
	}
}

export function refuseTestStart(
	input: StartRunInput,
	trigger: { kind: string },
): void {
	if (
		input.test !== undefined &&
		(trigger.kind !== "manual" || input.flowName === undefined)
	) {
		throw new Refusal("invalid", TEST_RUN_FROM_EDITOR);
	}
}

const NEWER = "Pin a newer output.";

export type ResolvedTestRun<P extends PinnedOutput = PinnedOutput> = {
	test: TestRunMarks<P>;
	types: Record<string, FlowNodeType>;
};

const unfinished = (outcome: string) =>
	outcome === "error" || outcome === "stopped" || outcome === "interrupted";

const jsonBytes = (value: unknown) =>
	Buffer.byteLength(JSON.stringify(value), "utf8");

export async function resolvePins<P extends PinnedOutput>(
	request: TestRunRequest | undefined,
	project: { id: string; spaceId: string },
	source: (runId: string) => Promise<PinSource<P> | null>,
): Promise<ResolvedTestRun<P> | null> {
	const pins = Object.entries(request?.pinned ?? {});
	const skipped = { ...request?.skipped };
	if (pins.length === 0 && Object.keys(skipped).length === 0) return null;
	const pinned: Record<string, P> = {};
	const types: Record<string, FlowNodeType> = {};
	let bytes = 0;
	for (const [nodeId, ref] of pins) {
		if (Object.hasOwn(skipped, nodeId)) {
			throw new Refusal(
				"invalid",
				`You pinned and skipped "${nodeId}". Choose one of the two.`,
			);
		}
		const lost = new PinNotHereError(
			"invalid",
			`Night Shift cannot find the output you pinned on "${nodeId}". ${NEWER}`,
			nodeId,
		);
		const found = await source(ref.runId);
		if (
			found === null ||
			found.run.spaceId !== project.spaceId ||
			found.run.projectId !== project.id
		) {
			throw lost;
		}
		const step = found.state.steps.get(ref.stepId);
		if (!step) throw lost;
		if (step.nodeId !== nodeId) {
			throw new Refusal(
				"invalid",
				`The output you pinned on "${nodeId}" is from another node. ${NEWER}`,
			);
		}
		if (step.scope !== null) {
			throw new Refusal(
				"invalid",
				`The output you pinned on "${nodeId}" is from a step inside a Subflow. ${NEWER}`,
			);
		}
		if (step.endedAt === null || step.outcome === null) {
			throw new PinNotHereError(
				"conflict",
				`The step you pinned on "${nodeId}" has not ended yet. Pin its output when it ends.`,
				nodeId,
			);
		}
		if (step.test === "skipped") {
			throw new Refusal(
				"invalid",
				`"${nodeId}" was skipped in that run, so it has no output. ${NEWER}`,
			);
		}
		const pin: P | undefined =
			step.test === "pinned"
				? found.state.test?.pinned[nodeId]
				: ({
						runId: ref.runId,
						stepId: step.id,
						endedAt: step.endedAt,
						outcome: step.outcome,
						outputs: step.outputs,
					} as P);
		if (!pin) throw lost;
		const size = jsonBytes(pin.outputs);
		if (size > PIN_MAX_BYTES) {
			throw new Refusal(
				"invalid",
				`The output you pinned on "${nodeId}" is larger than 1 MiB. Let the node run instead.`,
			);
		}
		bytes += size;
		if (bytes > TEST_RUN_MAX_BYTES) {
			throw new Refusal("invalid", PINS_TOO_LARGE);
		}
		pinned[nodeId] = pin;
		types[nodeId] = step.nodeType;
	}
	return { test: { pinned, skipped }, types };
}

export function checkTestRun(flow: Flow, resolved: ResolvedTestRun): void {
	const { pinned, skipped } = resolved.test;
	const nodeOf = (nodeId: string) => flow.nodes.find((n) => n.id === nodeId);
	const marks: [string, "pinned" | "skipped", string][] = [
		...Object.entries(pinned).map(
			([id, pin]) => [id, "pinned", pin.outcome] as [string, "pinned", string],
		),
		...Object.entries(skipped).map(
			([id, outcome]) =>
				[id, "skipped", outcome] as [string, "skipped", string],
		),
	];
	for (const [nodeId, mark, outcome] of marks) {
		const node = nodeOf(nodeId);
		if (!node) {
			throw new Refusal(
				"invalid",
				mark === "pinned"
					? `The flow has no node "${nodeId}" now. Unpin its output.`
					: `The flow has no node "${nodeId}" now. Stop skipping it.`,
			);
		}
		if (!standsIn(node)) {
			const label = NODE_TYPE_LABEL[node.type];
			throw new Refusal(
				"invalid",
				`"${nodeId}" is ${/^[AEIOU]/.test(label) ? "an" : "a"} ${label} node. A test run always runs it, so you cannot pin or skip it.`,
			);
		}
		const outcomes: readonly string[] = standInOutcomes(node);
		if (mark === "skipped") {
			if (!outcomes.includes(outcome)) {
				throw new Refusal(
					"invalid",
					`"${nodeId}" has no outcome "${outcome}". Skip it with one of its outcomes.`,
				);
			}
			continue;
		}
		if (resolved.types[nodeId] !== node.type) {
			throw new Refusal(
				"invalid",
				`"${nodeId}" is another type of node than in the run you pinned. ${NEWER}`,
			);
		}
		if (!outcomes.includes(outcome)) {
			throw new Refusal(
				"invalid",
				unfinished(outcome)
					? `The step you pinned on "${nodeId}" did not finish. Pin the output of a step that finished.`
					: `"${nodeId}" has no outcome "${outcome}" now. ${NEWER}`,
			);
		}
	}
}
