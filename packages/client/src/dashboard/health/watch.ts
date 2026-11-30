import type { DashboardSummary, FlowHealthRow } from "../types";

export { signalTitle } from "@nightshift/notifications/contract";

export type FlowWatch = NonNullable<FlowHealthRow["watch"]>;
export type FlowLevel = NonNullable<FlowWatch["level"]>["level"];
export type FlowSignal = FlowWatch["signals"][number];
export type SpaceWatch = NonNullable<DashboardSummary["watch"]>;
export type WatchedFlow = SpaceWatch["flows"][number];

const LEVEL: Record<FlowLevel, { label: string; hint: string }> = {
	decide: {
		label: "You decide",
		hint: "You stepped in on most of its last runs.",
	},
	check: {
		label: "You check",
		hint: "You stepped in on some of its last runs.",
	},
	own: {
		label: "On its own",
		hint: "You stepped in on none of its last runs.",
	},
};

export function flowLevelLabel(level: FlowLevel): string {
	return LEVEL[level].label;
}

export function flowLevelHint(level: FlowLevel): string {
	return LEVEL[level].hint;
}

export function signalFacts(
	signal: FlowSignal,
	format: { cost: (usd: number) => string; time: (ms: number) => string },
): { usual: string; now: string } | null {
	if (signal.now === undefined || signal.usual === undefined) return null;
	const say = signal.kind === "cost" ? format.cost : format.time;
	const { low, high } = signal.usual;
	return {
		usual: low === high ? say(high) : `${say(low)} to ${say(high)}`,
		now:
			signal.kind === "slow"
				? `${say(signal.now)}, still at work`
				: say(signal.now),
	};
}

export function signalScale(
	signal: FlowSignal,
): { low: number; high: number; now: number } | null {
	if (signal.now === undefined || signal.usual === undefined) return null;
	const top = Math.max(signal.now, signal.usual.high);
	if (top <= 0) return null;
	const share = (value: number) => Math.round((value / top) * 100);
	return {
		low: share(signal.usual.low),
		high: share(signal.usual.high),
		now: share(signal.now),
	};
}

export function signalId(flowKey: string, signal: FlowSignal): string {
	return `${flowKey}\n${signal.kind}\n${signal.since}`;
}

export function againstBefore(
	now: number,
	before: number,
	span: string,
): string {
	if (now === before) return `the same as the ${span} before`;
	const by = Math.abs(now - before);
	return `${by} ${now < before ? "fewer" : "more"} than the ${span} before`;
}
