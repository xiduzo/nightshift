import { Command } from "@langchain/langgraph";
import {
	type CascadeNode,
	cascadeOf,
	type FlowNode,
	isPersonTier,
	type JsonValue,
	lastModelTier,
	tierLabel,
} from "@nightshift/flows";
import type {
	GateBackgroundItem,
	StepOutcome,
	StepOutputs,
	StepRung,
} from "../../log";
import { CASCADE_RUNGS } from "../../read";
import { commitVisit } from "../position";
import type { StepEnd } from "../route";
import type {
	CascadePosition,
	CascadeTry,
	RunStateUpdate,
	RunStateValues,
} from "../state";

const START: CascadePosition = { tier: 0, try: 1, trail: [] };

export function climbAt(
	state: Pick<RunStateValues, "cascades">,
	node: Pick<FlowNode, "id">,
): CascadePosition {
	return state.cascades?.[node.id] ?? START;
}

function notHolding(outcome: StepOutcome): boolean {
	return outcome === "fail" || outcome === "error";
}

export type Climb<T = unknown> = {
	root: CascadeNode;
	at: CascadePosition;
	tier: T;
};

function tierLabelAt(node: CascadeNode, at: CascadePosition): string {
	const tier = cascadeOf(node)?.[at.tier];
	return tier === undefined ? "" : tierLabel(tier, at.tier);
}

export function climbValues(
	node: CascadeNode,
	at: CascadePosition,
): Record<string, JsonValue> {
	const previous = at.trail.at(-1);
	return {
		tier: tierLabelAt(node, at),
		try: at.try,
		previous: previous === undefined ? "" : (previous as JsonValue),
	};
}

export function climbOutputs(
	node: CascadeNode,
	at: CascadePosition,
): StepOutputs {
	return { tier: tierLabelAt(node, at), tries: at.trail.length + 1 };
}

function triesOf(node: CascadeNode, index: number): number {
	const tier = cascadeOf(node)?.[index];
	if (tier === undefined || isPersonTier(tier)) return 1;
	return tier.tries ?? 1;
}

function nextPlace(
	node: CascadeNode,
	at: Pick<CascadePosition, "tier" | "try">,
): Pick<CascadePosition, "tier" | "try"> | null {
	const tiers = cascadeOf(node) ?? [];
	if (at.try < triesOf(node, at.tier))
		return { tier: at.tier, try: at.try + 1 };
	if (at.tier + 1 < tiers.length) return { tier: at.tier + 1, try: 1 };
	return null;
}

function nextTry(
	node: CascadeNode,
	at: CascadePosition,
	done: CascadeTry,
): CascadePosition | null {
	const next = nextPlace(node, at);
	return next === null ? null : { ...next, trail: [...at.trail, done] };
}

export function stepRung(
	root: FlowNode,
	state: Pick<RunStateValues, "cascades">,
): StepRung | null {
	const tiers = cascadeOf(root);
	if (tiers !== undefined) {
		const node = root as CascadeNode;
		const at = climbAt(state, node);
		const tier = tiers[at.tier];
		if (tier === undefined) return null;
		return {
			by: isPersonTier(tier) ? "person" : CASCADE_RUNGS[node.type].by,
			tier: at.tier,
			...(nextPlace(node, at) === null ? { last: true as const } : {}),
		};
	}
	switch (root.type) {
		case "agent":
			return { by: "agent", last: true };
		case "call":
			return { by: "flow", last: true };
		case "decision":
			return { by: root.by, last: true };
		case "value":
			return root.by === "rule" ? null : { by: root.by, last: true };
		default:
			return null;
	}
}

export function tryAgain(
	node: CascadeNode,
	at: CascadePosition,
	note: string,
): CascadePosition {
	const last = lastModelTier(node);
	const tries = at.trail.filter(
		(done) => done.tier === tierLabelAt(node, { ...at, tier: last }),
	).length;
	return {
		tier: last,
		try: tries + 1,
		trail: at.trail,
		...(note === "" ? {} : { note }),
	};
}

const TRAIL_TEXT = 4000;

const clip = (text: string) =>
	text.length > TRAIL_TEXT ? `…${text.slice(-TRAIL_TEXT)}` : text;

function tryRecord(
	node: CascadeNode,
	at: CascadePosition,
	end: Pick<StepEnd, "outcome" | "outputs" | "error">,
): CascadeTry {
	const { outputs } = end;
	const text = (field: string) =>
		typeof outputs[field] === "string" ? (outputs[field] as string) : "";
	const said =
		text("summary") || text("note") || text("end_message") || text("ended");
	const summary = [said, end.error ?? ""]
		.filter((part) => part !== "")
		.join(" ");
	const record: CascadeTry = {
		tier: tierLabelAt(node, at),
		try: at.try,
		outcome: end.outcome,
		summary: clip(summary),
	};
	if (text("pick") !== "") record.pick = text("pick");
	if (typeof outputs.confidence === "number") {
		record.confidence = outputs.confidence;
	}
	if (text("log_tail") !== "") record.log_tail = clip(text("log_tail"));
	if (text("session_id") !== "") record.session_id = text("session_id");
	return record;
}

export function climbCommand(
	node: Pick<FlowNode, "id">,
	end: StepEnd,
	next: CascadePosition,
	extra?: RunStateUpdate,
): Command {
	return new Command({
		update: {
			...extra,
			nodes: { [node.id]: end.outputs },
			...commitVisit(node, end.visit),
			pending: { [node.id]: null },
			cascades: { [node.id]: next },
		},
		goto: node.id,
	});
}

const TRAIL_DATA = 16_000;

export function trailData(data: JsonValue | undefined): Partial<CascadeTry> {
	if (data === undefined || data === null) return {};
	return JSON.stringify(data).length > TRAIL_DATA ? {} : { data };
}

export function climbNext(
	{ root, at }: Pick<Climb, "root" | "at">,
	end: Pick<StepEnd, "outcome" | "outputs" | "error">,
	trail?: Partial<CascadeTry>,
): CascadePosition | null {
	if (!notHolding(end.outcome)) return null;
	return nextTry(root, at, { ...tryRecord(root, at, end), ...trail });
}

function tryLine(done: CascadeTry): string {
	const where = done.try > 1 ? `${done.tier} (try ${done.try})` : done.tier;
	if (done.pick !== undefined) {
		const sure =
			done.confidence === undefined
				? ""
				: ` with ${Math.round(done.confidence * 100)}%`;
		return `${where} picked ${done.pick}${sure}.`;
	}
	const said = done.summary.split("\n")[0]?.trim() ?? "";
	return `${where} ended ${done.outcome}${said === "" ? "." : `: ${said}`}`;
}

export function climbLines(trail: readonly CascadeTry[]): string {
	return trail.map((done) => `- ${tryLine(done)}`).join("\n");
}

export function climbBackground(
	trail: readonly CascadeTry[],
): GateBackgroundItem[] {
	return trail.map((done) => ({ text: tryLine(done), source: done.tier }));
}

export function climbRecommendation(
	trail: readonly CascadeTry[],
): { option: string; reason: string } | undefined {
	const picks = trail.filter((done) => done.pick !== undefined);
	const best = picks.reduce<CascadeTry | undefined>(
		(top, done) =>
			top === undefined || (done.confidence ?? -1) >= (top.confidence ?? -1)
				? done
				: top,
		undefined,
	);
	if (best?.pick === undefined) return undefined;
	return {
		option: best.pick,
		reason:
			best.confidence === undefined
				? `The tier ${best.tier} picked it.`
				: `The tier ${best.tier} was the most sure: ${Math.round(best.confidence * 100)}%.`,
	};
}
