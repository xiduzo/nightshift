import { changesOf, compareRuns, ownEndedRuns, runsAround } from "./changes";
import type {
	FlowChange,
	FlowNote,
	NoteEffect,
	NoteEffects,
	NoteMoment,
} from "./changes-types";
import type { RevisionIn, RunIn } from "./runs";

const NOTE_FLOWS = 3;

export function noteEffect(
	runs: readonly RunIn[],
	changes: readonly FlowChange[],
	moment: Pick<NoteMoment, "flow" | "at">,
): NoteEffect {
	const { before, after } = runsAround(runs, {
		before: moment.at,
		from: moment.at,
	});
	const from = before[0]?.createdAt ?? moment.at;
	return {
		flow: moment.flow,
		since: moment.at,
		...compareRuns(before, after),
		flowChanged: changes.some((change) => change.at >= from),
		changedAt:
			changes.filter((change) => change.at > moment.at).at(-1)?.at ?? null,
	};
}

export function notesOfFlow(
	flow: string,
	runs: readonly RunIn[],
	revisions: readonly RevisionIn[],
	moments: readonly NoteMoment[],
): FlowNote[] {
	const changes = changesOf(revisions);
	return moments
		.filter((moment) => moment.flow === flow)
		.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
		.map((moment) => {
			const { flow: _, ...effect } = noteEffect(runs, changes, moment);
			return { id: moment.id, text: moment.text, ...effect };
		});
}

export function runsByFlow(all: readonly RunIn[]): (flow: string) => RunIn[] {
	const byFlow = new Map<string, RunIn[]>();
	return (flow) => {
		const runs = byFlow.get(flow) ?? ownEndedRuns(flow, all);
		byFlow.set(flow, runs);
		return runs;
	};
}

export function momentsToCompare(
	moments: readonly NoteMoment[],
	runsOf: (flow: string) => readonly RunIn[],
): NoteMoment[] {
	const byNote = new Map<string, NoteMoment[]>();
	for (const moment of moments) {
		byNote.set(moment.id, [...(byNote.get(moment.id) ?? []), moment]);
	}
	return [...byNote.values()].flatMap((of) =>
		of
			.sort(
				(a, b) =>
					runsOf(b.flow).length - runsOf(a.flow).length ||
					a.flow.localeCompare(b.flow),
			)
			.slice(0, NOTE_FLOWS),
	);
}

export function noteEffects(
	moments: readonly NoteMoment[],
	runsOf: (flow: string) => readonly RunIn[],
	revisionsOf: ReadonlyMap<string, readonly RevisionIn[]>,
): NoteEffects {
	const changes = new Map<string, FlowChange[]>();
	const effects: NoteEffects = {};
	for (const moment of moments) {
		const of =
			changes.get(moment.flow) ?? changesOf(revisionsOf.get(moment.flow) ?? []);
		changes.set(moment.flow, of);
		effects[moment.id] = [
			...(effects[moment.id] ?? []),
			noteEffect(runsOf(moment.flow), of, moment),
		];
	}
	return effects;
}
