import type { LearningScope } from "@nightshift/flows";
import type { NoteChangeKind, NoteChangeReason } from "../../../contract";

export const RECORD_DAYS = 30;
export const FACTS_READ = 20_000;

export type NoteFact =
	| {
			kind: "given";
			at: number;
			runId: string | null;
			stepId: string | null;
			notes: readonly string[];
	  }
	| {
			kind: "judged";
			at: number;
			runId: string | null;
			stepId: string | null;
			sessionId: string | null;
			helped: readonly string[];
			wrong: readonly string[];
	  }
	| {
			kind: "changed";
			at: number;
			runId: string | null;
			note: string;
			change: NoteChangeKind;
			scope: LearningScope;
			file: string;
			reason: NoteChangeReason | null;
	  }
	| { kind: "tidied"; at: number; corrected: boolean };

export type NoteFactKind = NoteFact["kind"];

export type NoteRecord = {
	given: number;
	helped: number;
	wrong: number;
	seenAgain: number;
};

export type NoteLastChange = {
	change: Exclude<NoteChangeKind, "seen-again" | "refused">;
	reason: NoteChangeReason | null;
	at: number;
	runId: string | null;
};

const NO_RECORD: NoteRecord = { given: 0, helped: 0, wrong: 0, seenAgain: 0 };

export function lastReports(
	facts: readonly NoteFact[],
): Extract<NoteFact, { kind: "judged" }>[] {
	const last = new Map<string, Extract<NoteFact, { kind: "judged" }>>();
	let alone = 0;
	for (const fact of [...facts].sort((a, b) => a.at - b.at)) {
		if (fact.kind !== "judged") continue;
		const key =
			fact.sessionId === null
				? `alone ${alone++}`
				: `${fact.runId} ${fact.sessionId}`;
		last.set(key, fact);
	}
	return [...last.values()];
}

export function noteRecords(
	facts: readonly NoteFact[],
	since = 0,
): Map<string, NoteRecord> {
	const records = new Map<string, NoteRecord>();
	const of = (id: string) => {
		const record = records.get(id) ?? { ...NO_RECORD };
		records.set(id, record);
		return record;
	};
	const recent = facts.filter((fact) => fact.at >= since);
	const steps = new Set<string>();
	for (const fact of recent) {
		if (fact.kind === "given") {
			const step =
				fact.runId !== null && fact.stepId !== null
					? `${fact.runId}:${fact.stepId}`
					: null;
			for (const id of fact.notes) {
				if (step !== null && steps.has(`${step} ${id}`)) continue;
				if (step !== null) steps.add(`${step} ${id}`);
				of(id).given++;
			}
		}
		if (fact.kind === "changed" && fact.change === "seen-again") {
			of(fact.note).seenAgain++;
		}
	}
	for (const report of lastReports(recent)) {
		for (const id of report.helped) {
			if (!report.wrong.includes(id)) of(id).helped++;
		}
		for (const id of report.wrong) of(id).wrong++;
	}
	return records;
}

export type PickRecord = {
	given: number;
	helped: number;
	wrong: number;
	reported: number;
};

export function pickRecords(
	facts: readonly NoteFact[],
	since = 0,
): Map<string, PickRecord> {
	const recent = facts.filter((fact) => fact.at >= since);
	const stepOf = (fact: { runId: string | null; stepId: string | null }) =>
		fact.runId !== null && fact.stepId !== null
			? `${fact.runId}:${fact.stepId}`
			: null;
	const reported = new Set(
		recent.flatMap((fact) => {
			const step = fact.kind === "judged" ? stepOf(fact) : null;
			return step === null ? [] : [step];
		}),
	);
	const picks = new Map<string, PickRecord>();
	for (const [id, { given, helped, wrong }] of noteRecords(recent)) {
		picks.set(id, { given, helped, wrong, reported: 0 });
	}
	const counted = new Set<string>();
	for (const fact of recent) {
		const step = fact.kind === "given" ? stepOf(fact) : null;
		if (fact.kind !== "given" || step === null || !reported.has(step)) continue;
		for (const id of fact.notes) {
			const pick = picks.get(id);
			if (!pick || counted.has(`${step} ${id}`)) continue;
			counted.add(`${step} ${id}`);
			pick.reported++;
		}
	}
	return picks;
}

export function recordOf(
	records: ReadonlyMap<string, NoteRecord>,
	id: string,
): NoteRecord {
	return records.get(id) ?? NO_RECORD;
}

export type NoteFacts = {
	runsGiven(id: string, since?: number): Set<string>;
	wrongRuns(id: string, since: number): number;
	runTimes(id: string, since: number): number[];
	steps(
		id: string,
		since: number,
	): { helped: number; wrong: number; reported: number };
};

type RunMoment = { at: number; runId: string; step: string };

export function noteFacts(facts: readonly NoteFact[]): NoteFacts {
	const given = new Map<string, RunMoment[]>();
	const helped = new Map<string, RunMoment[]>();
	const wrong = new Map<string, RunMoment[]>();
	const reported = new Set<string>();
	const add = (into: Map<string, RunMoment[]>, id: string, at: RunMoment) => {
		const list = into.get(id);
		if (list) list.push(at);
		else into.set(id, [at]);
	};
	for (const fact of facts) {
		if (fact.kind !== "given" || fact.runId === null) continue;
		const moment = {
			at: fact.at,
			runId: fact.runId,
			step: `${fact.runId}:${fact.stepId}`,
		};
		for (const id of fact.notes) add(given, id, moment);
	}
	for (const report of lastReports(facts)) {
		if (report.runId === null) continue;
		const moment = {
			at: report.at,
			runId: report.runId,
			step: `${report.runId}:${report.stepId}`,
		};
		reported.add(moment.step);
		for (const id of report.wrong) add(wrong, id, moment);
		for (const id of report.helped) {
			if (!report.wrong.includes(id)) add(helped, id, moment);
		}
	}
	const since = (list: readonly RunMoment[] | undefined, from: number) =>
		(list ?? []).filter((moment) => moment.at >= from);
	const runsOf = (list: readonly RunMoment[] | undefined, from: number) =>
		new Set(since(list, from).map((moment) => moment.runId));
	const stepsOf = (list: readonly RunMoment[] | undefined, from: number) =>
		new Set(since(list, from).map((moment) => moment.step));
	return {
		runsGiven: (id, from = Number.NEGATIVE_INFINITY) =>
			runsOf(given.get(id), from),
		wrongRuns: (id, from) => runsOf(wrong.get(id), from).size,
		runTimes: (id, from) => {
			const first = new Map<string, number>();
			for (const { runId, at } of since(given.get(id), from)) {
				first.set(runId, Math.min(first.get(runId) ?? at, at));
			}
			return [...first.values()].sort((a, b) => a - b);
		},
		steps: (id, from) => ({
			helped: stepsOf(helped.get(id), from).size,
			wrong: stepsOf(wrong.get(id), from).size,
			reported: [...stepsOf(given.get(id), from)].filter((step) =>
				reported.has(step),
			).length,
		}),
	};
}

export function lastChanges(
	facts: readonly NoteFact[],
): Map<string, NoteLastChange> {
	const last = new Map<string, NoteLastChange>();
	for (const fact of facts) {
		if (
			fact.kind !== "changed" ||
			fact.change === "seen-again" ||
			fact.change === "refused"
		) {
			continue;
		}
		const before = last.get(fact.note);
		if (before && before.at > fact.at) continue;
		last.set(fact.note, {
			change: fact.change,
			reason: fact.reason,
			at: fact.at,
			runId: fact.runId,
		});
	}
	return last;
}

export function restoredByPerson(
	changes: ReadonlyMap<string, NoteLastChange>,
	id: string,
): boolean {
	return changes.get(id)?.change === "retired";
}

export function restoredSince(
	changes: ReadonlyMap<string, NoteLastChange>,
	id: string,
	since: number,
): boolean {
	const last = changes.get(id);
	return last?.change === "restored" && last.at >= since;
}
