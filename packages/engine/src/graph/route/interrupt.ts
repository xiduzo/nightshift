import {
	Command,
	interrupt,
	isGraphInterrupt,
	type LangGraphRunnableConfig,
} from "@langchain/langgraph";

import { outrun } from "../branches";
import type { NodeAction, StepContext } from "../context";
import { commitVisit, heldStep, holdEnded } from "../position";
import type {
	Parked,
	Pending,
	PendingGate,
	ResumeValue,
	RunStateValues,
} from "../state";
import { endOutrun } from "./outrun";
import { scopeOf } from "./scope";

export function interruptNode<K extends Pending["kind"]>(spec: {
	kind: K;
	nodeId: string;
	missing: string;
	value(pending: Extract<Pending, { kind: K }>): Parked;
	answer(
		pending: Extract<Pending, { kind: K }>,
		answer: Answer | undefined,
		state: RunStateValues,
		config: LangGraphRunnableConfig,
	): Command | Promise<Command>;
	stale?: {
		ctx: Pick<StepContext, "log" | "run" | "bus" | "flow" | "kindOf">;
		letGo(
			pending: Extract<Pending, { kind: K }>,
			state: RunStateValues,
			config: LangGraphRunnableConfig,
		): Command | Promise<Command>;
	};
}): NodeAction {
	return async (state, config) => {
		const pending = heldStep(state, spec.nodeId);
		if (pending?.kind !== spec.kind) {
			throw new Error(spec.missing);
		}
		const own = pending as Extract<Pending, { kind: K }>;
		let answer: ResumeValue | undefined;
		try {
			answer = interrupt<Parked, ResumeValue | undefined>(spec.value(own));
		} catch (error) {
			const { stale } = spec;
			if (
				isGraphInterrupt(error) &&
				stale &&
				holdEnded(await stale.ctx.log.state(stale.ctx.run.id), own)
			) {
				return stale.letGo(own, state, config);
			}
			throw error;
		}
		if (answer?.kind === "hold") {
			const { stale } = spec;
			if (!stale || own.stepId === null) return holdAgain(config);
			const run = await stale.ctx.log.state(stale.ctx.run.id);
			const step = run.steps.get(own.stepId);
			if (step && outrun(stale.ctx.flow, run, spec.nodeId, scopeOf(config))) {
				return endOutrun(stale.ctx, spec.nodeId, step, state);
			}
			return holdAgain(config);
		}
		return spec.answer(own, answer, state, config);
	};
}

type Answer = Exclude<ResumeValue, { kind: "hold" }>;

function holdAgain(config: LangGraphRunnableConfig): Command {
	const self = config.metadata?.langgraph_node;
	if (typeof self !== "string") {
		throw new Error("A held node does not know its own name.");
	}
	return new Command({ goto: self });
}

type GateSpec = Parameters<typeof interruptNode<"gate">>[0];

export function askAgain(node: { id: string }): Command {
	return new Command({
		update: { pending: { [node.id]: null } },
		goto: node.id,
	});
}

export function openAgain(
	node: { id: string },
	pending: Pick<PendingGate, "visit">,
): Command {
	return new Command({
		update: {
			pending: { [node.id]: null },
			...commitVisit(node, pending.visit - 1),
		},
		goto: node.id,
	});
}

export function gateNode(
	node: { id: string },
	ctx: Pick<StepContext, "log" | "run" | "bus" | "flow" | "kindOf">,
	spec: {
		answer: GateSpec["answer"];
		what?: "question";
	},
): NodeAction {
	return interruptNode({
		kind: "gate",
		nodeId: node.id,
		missing: `No ${spec.what ?? "Gate"} is open at node "${node.id}".`,
		value: (pending) => ({
			kind: "gate",
			stepId: pending.stepId,
			nodeId: node.id,
			question: pending.question,
			choices: pending.choices,
			...(pending.deadline ? { deadline: pending.deadline } : {}),
		}),
		answer: spec.answer,
		stale: { ctx, letGo: (pending) => openAgain(node, pending) },
	});
}
