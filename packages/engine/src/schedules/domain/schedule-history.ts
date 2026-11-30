export type ScheduleRecord =
	| { kind: "fired"; at: number; runId: string }
	| { kind: "failed"; at: number; error: string }
	| { kind: "skipped"; at: number; reason: string; runId: string | null };

export type ScheduleHistory = {
	lastAt: number;
	last: ScheduleRecord;
	runIds: string[];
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

export type ScheduleFact =
	| {
			kind: "run-started";
			projectId: string;
			scheduleId: string;
			at: number;
			runId: string;
	  }
	| ({ kind: "fired" } & ScheduleFiredFact)
	| ({ kind: "skipped" } & ScheduleSkippedFact);

export type ScheduleHistories = {
	of(projectId: string, scheduleId: string): ScheduleHistory | undefined;
};

export type ScheduleHistoryBook = ScheduleHistories & {
	apply(fact: ScheduleFact): void;
};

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

export function createScheduleHistories(): ScheduleHistoryBook {
	const history = new Map<string, ScheduleHistory>();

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
			});
			return;
		}
		if (runId && !current.runIds.includes(runId)) current.runIds.push(runId);
		if (fact.at >= current.lastAt) {
			current.lastAt = fact.at;
			current.last = fact;
		}
	}

	return {
		of: (projectId, scheduleId) =>
			history.get(scheduleKey(projectId, scheduleId)),
		apply(fact) {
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
