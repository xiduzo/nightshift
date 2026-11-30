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
	| { kind: "tidied"; at: number };

export type NoteFactKind = NoteFact["kind"];

export type NoteRecord = {
	given: number;
	helped: number;
	wrong: number;
	seenAgain: number;
};

export type NoteLastChange = {
	change: Exclude<NoteChangeKind, "seen-again">;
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

export function recordOf(
	records: ReadonlyMap<string, NoteRecord>,
	id: string,
): NoteRecord {
	return records.get(id) ?? NO_RECORD;
}

export function wrongRuns(
	facts: readonly NoteFact[],
	id: string,
	since: number,
): number {
	const runs = new Set<string>();
	for (const report of lastReports(facts)) {
		if (report.at < since || report.runId === null) continue;
		if (report.wrong.includes(id)) runs.add(report.runId);
	}
	return runs.size;
}

export function lastChanges(
	facts: readonly NoteFact[],
): Map<string, NoteLastChange> {
	const last = new Map<string, NoteLastChange>();
	for (const fact of facts) {
		if (fact.kind !== "changed" || fact.change === "seen-again") continue;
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
