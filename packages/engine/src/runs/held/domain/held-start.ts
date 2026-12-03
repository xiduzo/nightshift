import { MINUTE_MS } from "@nightshift/time";
import type { StartRunInput } from "../../../contract";

export const HELD_START_GONE = "This start does not wait any more.";

export const MIN_WAIT_MINUTES = 15;
export const MAX_WAIT_MINUTES = 1440;

export const HELD_STARTS_END = ["time", "person", "cancelled"] as const;
export type HeldStartEnd = (typeof HELD_STARTS_END)[number];

export type HeldInput = StartRunInput extends infer Input
	? Input extends StartRunInput
		? Omit<Input, "startedBy">
		: never
	: never;

export type HeldTrigger = {
	kind: "schedule" | "webhook";
	scheduleId: string;
	at: number;
};

export type HeldStart = {
	holdId: string;
	spaceId: string;
	projectId: string;
	walkerId: string;
	input: HeldInput;
	startedBy: string | null;
	trigger: HeldTrigger | null;
	at: number;
	startAt: number;
	latest: number;
	share: number;
};

export type HeldStartEnded = {
	holdId: string;
	how: HeldStartEnd;
	runId: string | null;
	error: string | null;
};

export type HeldStartFact =
	| ({ kind: "held" } & HeldStart)
	| ({ kind: "ended" } & HeldStartEnded);

export function openHeldStarts(facts: readonly HeldStartFact[]): HeldStart[] {
	const open = new Map<string, HeldStart>();
	for (const fact of facts) {
		if (fact.kind === "held") {
			const { kind: _kind, ...held } = fact;
			open.set(held.holdId, held);
		} else {
			open.delete(fact.holdId);
		}
	}
	return [...open.values()].sort(
		(a, b) => a.startAt - b.startAt || a.holdId.localeCompare(b.holdId),
	);
}

export function waitUntil(
	from: number,
	waitMinutes: number,
	stopAt: number | undefined,
): number {
	const end = from + waitMinutes * MINUTE_MS;
	return stopAt === undefined ? end : Math.min(end, stopAt);
}

export function dueHeldStarts(
	open: readonly HeldStart[],
	walkerId: string,
	now: number,
): HeldStart[] {
	return open.filter(
		(held) =>
			held.walkerId === walkerId && (now >= held.startAt || now >= held.latest),
	);
}

export function heldInputOf(input: StartRunInput): {
	input: HeldInput;
	startedBy: string | null;
} {
	const { startedBy, ...rest } = input;
	return { input: rest, startedBy: startedBy ?? null };
}

export function withStarter(held: HeldStart): StartRunInput {
	return held.startedBy === null
		? held.input
		: { ...held.input, startedBy: held.startedBy };
}

export type HeldStartView = {
	holdId: string;
	projectId: string;
	scheduleId: string | null;
	flowName: string | null;
	startedBy: string | null;
	at: number;
	startAt: number;
	latest: number;
	share: number;
};

export function heldStartView(held: HeldStart): HeldStartView {
	return {
		holdId: held.holdId,
		projectId: held.projectId,
		scheduleId: held.trigger?.scheduleId ?? null,
		flowName: held.input.flowName ?? null,
		startedBy: held.startedBy,
		at: held.at,
		startAt: held.startAt,
		latest: held.latest,
		share: held.share,
	};
}

export function endOf(
	held: HeldStart,
	how: HeldStartEnd,
	outcome: { runId: string } | { error: string } | null,
): HeldStartEnded & { projectId: string } {
	return {
		holdId: held.holdId,
		projectId: held.projectId,
		how,
		runId: outcome && "runId" in outcome ? outcome.runId : null,
		error: outcome && "error" in outcome ? outcome.error : null,
	};
}
