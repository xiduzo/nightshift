import { Command, type LangGraphRunnableConfig } from "@langchain/langgraph";
import {
	type AskForm,
	type DecisionNode,
	type FlowNode,
	optionProblem,
	renderGateQuestion,
	renderTemplate,
	type TemplateContext,
} from "@nightshift/flows";
import { messageOf } from "@nightshift/refusal";

import type {
	GateChoice,
	GateDeadline,
	StepEvent,
	StepOutputs,
} from "../../../../log";
import { type Climb, climbOutputs } from "../../../cascade";
import type { NodeAction, StepContext } from "../../../context";
import type { DoneStep } from "../../../position";

import {
	askAgain,
	askNodeId,
	gateNode,
	route,
	routeDone,
	type StepEnd,
	scopeOf,
} from "../../../route";
import type { PendingGate, ResumeValue, RunStateValues } from "../../../state";
import {
	type BriefSpec,
	beginStep,
	type OpenStep,
	openGate,
	RESUME_RULES,
	resumePoint,
	scoreGate,
	writeBrief,
} from "../../../step";

import { parseTime } from "../../hold";
import { type Chooser, decisionOutputs, gateChoices } from "./chooser";

export function personChooser(node: DecisionNode, ctx: StepContext): Chooser {
	return gateChooser(node, ctx, {
		question: (tctx) => renderGateQuestion(node, tctx),
		choices: gateChoices(node),
		lockScreen: node.lockScreen === true,
		deadline: node.deadline,
		brief: decisionBrief(node, node),
	});
}

export function decisionBrief(
	node: DecisionNode,
	fields: BriefSpec["fields"],
	known?: BriefSpec["known"],
): BriefSpec {
	return {
		fields,
		impacts: Object.fromEntries(
			node.options.map((option) => [option.name, option.impact]),
		),
		recommends: true,
		...(known ? { known } : {}),
	};
}

export type GateAsk = {
	question: (tctx: TemplateContext) => string;
	choices: GateChoice[];
	lockScreen?: boolean;
	deadline?: DecisionNode["deadline"];
	outputs?: StepOutputs;
	climb?: Climb;
	form?: (step: OpenStep) => Promise<AskForm>;
	brief?: BriefSpec;
};

export function gateChooser(
	node: FlowNode,
	ctx: StepContext,
	ask: GateAsk,
): Chooser {
	return async (state, config) => {
		const asked = await ensureOpen(ctx, node, state, config, ask);
		if (asked.kind === "parked") return asked.command;
		if (asked.kind === "done") {
			return routeDone(ctx, state, node, asked.done, config);
		}
		if (asked.kind === "failed")
			return route(ctx, state, node, asked.end, config);
		const { climb } = ask;
		const outputs = climb
			? { ...climbOutputs(climb.root, climb.at), ...ask.outputs }
			: ask.outputs;
		const pending: PendingGate = {
			kind: "gate",
			stepId: asked.stepId,
			nodeId: node.id,
			visit: asked.visit,
			question: asked.question,
			choices: asked.choices,
			...(asked.deadline ? { deadline: asked.deadline } : {}),
			...(outputs ? { outputs } : {}),
			...(climb ? { climb: true as const } : {}),
			...(asked.form ? { form: asked.form } : {}),
		};
		return new Command({ update: { pending }, goto: askNodeId(node.id) });
	};
}

export function gateAskNode(node: DecisionNode, ctx: StepContext): NodeAction {
	return gateNode(node, ctx, {
		async answer(pending, answer, state, config) {
			if (answer?.kind !== "gate") return askAgain(node);
			const done = await resolve(ctx, node, state, config, pending, answer);
			if (done.kind === "parked") return done.command;
			return route(ctx, state, node, done.end, config);
		},
	});
}

type OpenGate = {
	kind: "open";
	stepId: string;
	visit: number;
	question: string;
	choices: GateChoice[];
	deadline: GateDeadline | null;
	form: AskForm | null;
};
type Ensured =
	| OpenGate
	| { kind: "parked"; command: Command }
	| { kind: "done"; done: DoneStep }
	| { kind: "failed"; end: StepEnd };

async function ensureOpen(
	ctx: StepContext,
	node: FlowNode,
	state: RunStateValues,
	config: LangGraphRunnableConfig,
	ask: GateAsk,
): Promise<Ensured> {
	const runState = await ctx.log.state(ctx.run.id);
	const point = resumePoint(
		node,
		state,
		runState,
		scopeOf(config),
		RESUME_RULES.gate,
	);
	if (point.kind === "done") return { kind: "done", done: point };
	if (point.kind === "continue" && point.step.gate) {
		const {
			step: own,
			step: { gate },
		} = point;
		return {
			kind: "open",
			stepId: own.id,
			visit: own.visit,
			question: gate.question,
			choices: gate.choices,
			deadline: gate.deadline,
			form: gate.form,
		};
	}
	const begun = await beginStep(
		ctx,
		node,
		state,
		config,
		ask.climb
			? { kind: "new", untimed: true, climb: ask.climb }
			: { kind: "new" },
		runState,
	);
	if (begun.kind === "parked") return begun;
	const step = begun.step;
	try {
		const asked = await open(ctx, ask, step);
		return { kind: "open", ...asked };
	} catch (error) {
		return {
			kind: "failed",
			end: await step.end(
				"error",
				{ ...ask.outputs, ...decisionOutputs("error", "", step.visit) },
				`${ask.form ? "The question" : "The Gate"} could not open: ${messageOf(error)}`,
			),
		};
	}
}

async function open(
	ctx: StepContext,
	ask: GateAsk,
	step: OpenStep,
): Promise<Omit<OpenGate, "kind">> {
	const { stepId, visit } = step;
	try {
		const question = ask.question(step.tctx);
		const { choices } = ask;
		const deadline = deadlineOf(
			ask.deadline,
			step.tctx,
			ctx.now(),
			ctx.minuteMs,
		);
		const form = ask.form ? await ask.form(step) : null;
		const brief = ask.brief
			? await writeBrief(ctx, step, { question, choices, spec: ask.brief })
			: null;
		await openGate(ctx, step, {
			question,
			choices,
			lockScreen: ask.lockScreen === true,
			deadline,
			...(form ? { form } : {}),
			brief,
		});
		return {
			stepId,
			visit,
			question,
			choices: brief?.choices ?? choices,
			deadline,
			form,
		};
	} finally {
		step.leaveOpen();
	}
}

function deadlineOf(
	deadline: DecisionNode["deadline"],
	tctx: TemplateContext,
	now: number,
	minuteMs: number,
): GateDeadline | null {
	if (deadline === undefined) return null;
	if (deadline.minutes !== undefined) {
		return { at: now + deadline.minutes * minuteMs, choose: deadline.choose };
	}
	const text = renderTemplate(deadline.at ?? "", tctx).trim();
	const at = parseTime(text, now);
	if (at === null) {
		throw new Error(
			`The deadline "${text}" is not valid. Write a date and time like 2026-10-18T07:00, or a time like 07:00.`,
		);
	}
	return { at, choose: deadline.choose };
}

export type GateEnding = {
	outcome: string;
	climbs: boolean;
	outputs?: StepOutputs;
	note?: string;
	event?: StepEvent;
};

function deadlineNote(choice: string): string {
	return `Nobody answered by the deadline, so Night Shift chose "${choice}".`;
}

export async function resolve(
	ctx: StepContext,
	node: FlowNode,
	state: RunStateValues,
	config: LangGraphRunnableConfig,
	gate: PendingGate,
	answer: Extract<ResumeValue, { kind: "gate" }>,
	endOf?: (choice: string) => GateEnding,
): Promise<
	{ kind: "parked"; command: Command } | { kind: "ended"; end: StepEnd }
> {
	const begun = await beginStep(ctx, node, state, config, {
		kind: "continue",
		stepId: gate.stepId,
		quiet: true,
	});
	if (begun.kind === "parked") return begun;
	const step = begun.step;
	const { choice } = answer;
	const note = answer.byDeadline ? deadlineNote(choice) : (answer.note ?? "");
	const problem = optionProblem(gate.choices, choice);
	if (problem !== null) {
		return {
			kind: "ended",
			end: await step.end(
				"error",
				decisionOutputs("error", "", step.visit),
				problem,
			),
		};
	}
	const ending: GateEnding = endOf?.(choice) ?? {
		outcome: choice,
		climbs: false,
	};
	step.record(null, {
		type: "gate-resolved",
		choice,
		note: ending.note ?? note,
		...(answer.byDeadline ? { byDeadline: true as const } : {}),
	});
	if (ending.event) step.record(null, ending.event);
	const end = await step.end(
		ending.outcome,
		{
			...gate.outputs,
			...(ending.outputs ?? decisionOutputs(ending.outcome, note, step.visit)),
		},
		null,
		ending.climbs ? { skipWrites: true } : undefined,
	);
	await scoreGate(ctx, step.stepId, answer);
	return { kind: "ended", end };
}
