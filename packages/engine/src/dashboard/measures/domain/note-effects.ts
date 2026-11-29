import { changesOf, compareRuns, ownEndedRuns, runsAround } from "./changes";
import type {
	FlowChange,
	FlowNote,
	NoteEffect,
	NoteEffects,
	NoteMoment,
} from "./changes-types";
import type { RevisionIn, RunIn } from "./runs";

/**
 * Whether a kept note helped (ADR 49): the runs of a flow from the first
 * run that got the note on, against the runs before it. The numbers and
 * the window are those of a change of the flow (`runsAround` and
 * `compareRuns`). Nothing here judges a note: under 3 runs on a side the
 * verdict is `few`, and a person decides what a difference means.
 */

/** The most flows one note is compared in. */
const NOTE_FLOWS = 3;

/**
 * Before and after one note in one flow. `runs`: the flow's own ended
 * runs, oldest first. `changes`: the changes of the flow, as `changesOf`
 * gives them.
 */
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
	};
}

/**
 * The kept notes that reached one flow, oldest first, each with its
 * before and after. `runs`: the flow's own ended runs, oldest first.
 */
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

/** The flows of a project's runs, each with its own ended runs, read once. */
export function runsByFlow(all: readonly RunIn[]): (flow: string) => RunIn[] {
	const byFlow = new Map<string, RunIn[]>();
	return (flow) => {
		const runs = byFlow.get(flow) ?? ownEndedRuns(flow, all);
		byFlow.set(flow, runs);
		return runs;
	};
}

/**
 * The moments to compare: of each note, the {@link NOTE_FLOWS} flows with
 * the most runs, the flow with the most first.
 */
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

/**
 * The effects of the notes, by the id of the note, in the order of
 * `moments`. `revisionsOf`: the revisions of each flow the moments name.
 */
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
