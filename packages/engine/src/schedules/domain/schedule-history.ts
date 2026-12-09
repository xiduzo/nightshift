export type ScheduleRecord =
	| { kind: "fired"; at: number; runId: string }
	| { kind: "failed"; at: number; error: string }
	| { kind: "skipped"; at: number; reason: string; runId: string | null };

export type HeldStart = {
	at: number;
	startAt: number;
	latest: number;
	share: number;
};

export type ScheduleHold = HeldStart & { holdId: string; scheduleId: string };

export type HoldRef = { at: number; holdId: string };

export type ScheduleHistory = {
	lastAt: number;
	last: ScheduleRecord | null;
	runIds: string[];
	held: HoldRef | null;
};

export type ScheduleFiredFact = {
	projectId: string;
	scheduleId: string;
	at: number;
	runId: string | null;
	error: string | null;
};

export type ScheduleSkippedFact = {
	projectId: string;
	scheduleId: string;
	at: number;
	reason: string;
	runId: string | null;
};

export type ScheduleHeldFact = HoldRef & {
	projectId: string;
	scheduleId: string;
};

export type ScheduleHoldEndedFact = {
	holdId: string;
	runId: string | null;
	error: string | null;
};

const HELD_REMOVED = "The start that waited for a cleaner hour was removed.";

export type ScheduleFact =
	| {
			kind: "run-started";
			projectId: string;
			scheduleId: string;
			at: number;
			runId: string;
	  }
	| ({ kind: "fired" } & ScheduleFiredFact)
	| ({ kind: "skipped" } & ScheduleSkippedFact)
	| ({ kind: "held" } & ScheduleHeldFact)
	| ({ kind: "hold-ended" } & ScheduleHoldEndedFact);

export type ScheduleHistories = {
	of(projectId: string, scheduleId: string): ScheduleHistory | undefined;
};

type HoldOwner = { projectId: string; scheduleId: string; ended: boolean };

export type ScheduleBookState = {
	histories: [string, ScheduleHistory][];
	holds: [string, HoldOwner][];
};

export type ScheduleHistoryBook = ScheduleHistories & {
	apply(fact: ScheduleFact): void;
	state(): ScheduleBookState;
};

const OVERLAP_LOOKBACK = 5;

export function scheduleKey(projectId: string, scheduleId: string): string {
	return `${projectId}/${scheduleId}`;
}

function firedRecord(fact: ScheduleFiredFact): ScheduleRecord {
	return fact.runId
		? { kind: "fired", at: fact.at, runId: fact.runId }
		: {
				kind: "failed",
				at: fact.at,
				error: fact.error ?? "The run did not start.",
			};
}

function heldEndRecord(
	at: number,
	fact: ScheduleHoldEndedFact,
): ScheduleRecord {
	if (fact.runId) return { kind: "fired", at, runId: fact.runId };
	if (fact.error) return { kind: "failed", at, error: fact.error };
	return { kind: "skipped", at, reason: HELD_REMOVED, runId: null };
}

export function createScheduleHistories(
	from?: ScheduleBookState,
): ScheduleHistoryBook {
	const history = new Map<string, ScheduleHistory>(from?.histories);
	const holds = new Map<string, HoldOwner>(from?.holds);

	function record(
		projectId: string,
		scheduleId: string,
		fact: ScheduleRecord,
	): void {
		const key = scheduleKey(projectId, scheduleId);
		const current = history.get(key);
		const runId = fact.kind === "fired" ? fact.runId : null;
		if (!current) {
			history.set(key, {
				lastAt: fact.at,
				last: fact,
				runIds: runId ? [runId] : [],
				held: null,
			});
			return;
		}
		if (runId && !current.runIds.includes(runId)) {
			current.runIds.push(runId);
			if (current.runIds.length > OVERLAP_LOOKBACK) current.runIds.shift();
		}
		const ends =
			fact.kind === "skipped"
				? fact.at === current.held?.at
				: fact.at >= (current.held?.at ?? Number.POSITIVE_INFINITY);
		if (ends) current.held = null;
		if (fact.at >= current.lastAt) {
			current.lastAt = fact.at;
			current.last = fact;
		}
	}

	function hold(fact: ScheduleHeldFact): void {
		if (holds.get(fact.holdId)?.ended) return;
		holds.set(fact.holdId, {
			projectId: fact.projectId,
			scheduleId: fact.scheduleId,
			ended: false,
		});
		const key = scheduleKey(fact.projectId, fact.scheduleId);
		const held: HoldRef = { at: fact.at, holdId: fact.holdId };
		const current = history.get(key);
		if (!current) {
			history.set(key, {
				lastAt: fact.at,
				last: null,
				runIds: [],
				held,
			});
			return;
		}
		if (fact.at < current.lastAt) return;
		current.lastAt = fact.at;
		current.held = held;
	}

	function holdEnded(fact: ScheduleHoldEndedFact): void {
		const owner = holds.get(fact.holdId);
		if (!owner || owner.ended) return;
		owner.ended = true;
		const held = history.get(
			scheduleKey(owner.projectId, owner.scheduleId),
		)?.held;
		if (held?.holdId !== fact.holdId) return;
		record(owner.projectId, owner.scheduleId, heldEndRecord(held.at, fact));
	}

	function state(): ScheduleBookState {
		const open: [string, HoldOwner][] = [];
		const lastEnded = new Map<string, [string, HoldOwner]>();
		for (const [holdId, owner] of holds) {
			if (!owner.ended) open.push([holdId, owner]);
			else
				lastEnded.set(scheduleKey(owner.projectId, owner.scheduleId), [
					holdId,
					owner,
				]);
		}
		return { histories: [...history], holds: [...open, ...lastEnded.values()] };
	}

	return {
		of: (projectId, scheduleId) =>
			history.get(scheduleKey(projectId, scheduleId)),
		state,
		apply(fact) {
			if (fact.kind === "held") {
				hold(fact);
				return;
			}
			if (fact.kind === "hold-ended") {
				holdEnded(fact);
				return;
			}
			if (fact.kind === "run-started") {
				record(fact.projectId, fact.scheduleId, {
					kind: "fired",
					at: fact.at,
					runId: fact.runId,
				});
			} else if (fact.kind === "fired") {
				record(fact.projectId, fact.scheduleId, firedRecord(fact));
			} else {
				record(fact.projectId, fact.scheduleId, {
					kind: "skipped",
					at: fact.at,
					reason: fact.reason,
					runId: fact.runId,
				});
			}
		},
	};
}
