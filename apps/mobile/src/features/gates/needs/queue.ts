import {
	gateOrder,
	mayAnswer,
	type OpenGate,
	type RunSummary,
} from "@nightshift/client";

export type NeedsItem =
	| { kind: "gate"; key: string; gate: OpenGate }
	| { kind: "run"; key: string; run: RunSummary };

export type NeedsParts = {
	gates: readonly OpenGate[] | undefined;
	runs: readonly RunSummary[] | undefined;
};

export function needsItems(parts: NeedsParts): NeedsItem[] {
	return [
		...gateOrder((parts.gates ?? []).filter(mayAnswer)).map(
			(gate): NeedsItem => ({
				kind: "gate",
				key: `gate:${gate.runId}:${gate.stepId}`,
				gate,
			}),
		),
		...(parts.runs ?? []).map(runItem),
	];
}

export function runItem(run: RunSummary): NeedsItem {
	return { kind: "run", key: `run:${run.id}`, run };
}

function plural(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`;
}

export function waitsText(count: number): string {
	return `${plural(count, "thing waits", "things wait")} for you`;
}

export function needsTabLabel(count: number): string {
	return count === 0 ? "Needs you" : `Needs you, ${waitsText(count)}`;
}
