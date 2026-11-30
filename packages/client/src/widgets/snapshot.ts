import { gateOrder, mayAnswer, type OpenGate } from "../gates";
import { type GlanceTone, glanceTone } from "./tone";

const GLANCE_ITEMS = 3;

export type GlanceItem = {
	id: string;
	flow: string;
	detail: string;
	tone: GlanceTone;
};

export type GlanceSnapshot = {
	now: number;
	nowText: string;
	items: GlanceItem[];
	laterText: string;
};

export function nowText(count: number): string {
	if (count === 0) return "Nothing needs you now";
	return count === 1 ? "1 thing needs you now" : `${count} things need you now`;
}

function laterText(count: number): string {
	if (count === 0) return "";
	return count === 1
		? "1 Gate waits for later"
		: `${count} Gates wait for later`;
}

export type GlanceLook = { key: string; flow: string };

type GlanceGate = Pick<
	OpenGate,
	| "runId"
	| "stepId"
	| "flowName"
	| "canAnswer"
	| "answerPending"
	| "deadline"
	| "openedAt"
	| "urgency"
>;

export function glanceSnapshot({
	gates,
	looks = [],
	time,
}: {
	gates: readonly GlanceGate[];
	looks?: readonly GlanceLook[];
	time: (epochMs: number) => string;
}): GlanceSnapshot {
	const open = gates.filter(mayAnswer);
	const nowGates = gateOrder(open.filter((gate) => gate.urgency === "now"));
	const items: GlanceItem[] = [
		...nowGates.map(
			(gate): GlanceItem => ({
				id: `gate:${gate.runId}:${gate.stepId}`,
				flow: gate.flowName ?? "Quick run",
				detail: gate.deadline
					? `Answer by ${time(gate.deadline.at)}`
					: "Waits for your answer",
				tone: glanceTone("waiting"),
			}),
		),
		...looks.map(
			(look): GlanceItem => ({
				id: `look:${look.key}`,
				flow: look.flow,
				detail: "Needs a look",
				tone: glanceTone("failed"),
			}),
		),
	];
	return {
		now: items.length,
		nowText: nowText(items.length),
		items: items.slice(0, GLANCE_ITEMS),
		laterText: laterText(open.length - nowGates.length),
	};
}

export function glanceLooks(
	watch:
		| {
				flows: readonly {
					key: string;
					flow: string;
					signals: readonly { severe: boolean }[];
				}[];
		  }
		| undefined,
): GlanceLook[] {
	return (watch?.flows ?? [])
		.filter((flow) => flow.signals.some((signal) => signal.severe))
		.map((flow) => ({ key: flow.key, flow: flow.flow }));
}
