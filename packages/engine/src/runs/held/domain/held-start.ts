import { cleanerWaitMinutesSchema } from "@nightshift/flows";
import { MINUTE_MS } from "@nightshift/time";
import type { HeldStartView, StartRunInput } from "../../../contract";

export const HELD_START_GONE = "This start does not wait any more.";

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

export type HeldStartMove = {
	holdId: string;
	startAt: number;
	share: number;
};

export type HeldStartFact =
	| ({ kind: "held" } & HeldStart)
	| ({ kind: "moved" } & HeldStartMove)
	| ({ kind: "ended" } & HeldStartEnded);

export type OpenHeldStarts = {
	apply(fact: HeldStartFact): void;
	list(): HeldStart[];
};

export function openHeldStarts(): OpenHeldStarts {
	const open = new Map<string, HeldStart>();
	return {
		apply(fact) {
			if (fact.kind === "held") {
				const { kind: _kind, ...held } = fact;
				open.set(held.holdId, held);
			} else if (fact.kind === "moved") {
				const held = open.get(fact.holdId);
				if (held) {
					open.set(fact.holdId, {
						...held,
						startAt: fact.startAt,
						share: fact.share,
					});
				}
			} else {
				open.delete(fact.holdId);
			}
		},
		list: () => [...open.values()].sort(soonestFirst),
	};
}

export function soonestFirst(
	a: Pick<HeldStart, "startAt" | "holdId">,
	b: Pick<HeldStart, "startAt" | "holdId">,
): number {
	return a.startAt - b.startAt || a.holdId.localeCompare(b.holdId);
}

export function waitProblem(waitMinutes: number): string | null {
	const wait = cleanerWaitMinutesSchema.safeParse(waitMinutes);
	return wait.success
		? null
		: wait.error.issues.map((issue) => issue.message).join(" ");
}

export function waitUntil(
	from: number,
	waitMinutes: number,
	stopAt: number | undefined,
): number {
	const end = from + waitMinutes * MINUTE_MS;
	return stopAt === undefined ? end : Math.min(end, stopAt);
}

export function movedStart(
	held: HeldStart,
	pick: { at: number; share: number } | null,
): HeldStartMove | null {
	if (!pick || pick.at === held.startAt) return null;
	return { holdId: held.holdId, startAt: pick.at, share: pick.share };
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

export type ScheduleHeldStart = Pick<
	HeldStartView,
	"holdId" | "at" | "startAt" | "latest" | "share"
> & { scheduleId: string };

export function scheduleHeldStarts(
	starts: readonly HeldStartView[],
): ScheduleHeldStart[] {
	return starts.flatMap(({ holdId, scheduleId, at, startAt, latest, share }) =>
		scheduleId === null
			? []
			: [{ holdId, scheduleId, at, startAt, latest, share }],
	);
}
