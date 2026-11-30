import { NIGHT_SHIFT } from "../../../contract";
import type { TranscriptEntry } from "../../../log";
import { PATTERN_RUNS } from "../../../run-status";
import type { NoteMoment } from "../../kept";
import {
	evidenceSteps,
	learningEvidence,
	type NoteComparison,
} from "../domain/evidence";
import {
	type EndedRun,
	HISTORY_RUNS,
	type LookQueue,
	NOTHING,
	RECENT_RUNS,
	type RunLookBack,
	runsBefore,
	TRANSCRIPT_LINES,
} from "../domain/look-back";
import { proposedOf, signalsToLookAt } from "../domain/scope";
import { answeredGates, learningSignals } from "../domain/signals";
import type { KnownLearnings } from "./list-known-learnings";
import type { AskLearner, CompareNotes, RunsToLearnFrom } from "./ports";
import type { ProposeFromRun } from "./propose-from-run";

export type LookBackAtRunPorts = {
	runs: Pick<RunsToLearnFrom, "space">;
	/** The Learner of this computer. A failure is logged by the caller: the run is not looked at again. */
	learn: AskLearner;
	/** The plain lines of a transcript's end: `transcriptLines` of the read model. */
	lines: (entries: readonly TranscriptEntry[], max: number) => string[];
	/** How long one look may take. */
	timeoutMs: number;
	/** One look at a time. The wire makes it once per look back. */
	queue: LookQueue;
	/** `readLearnsFromRuns`, bound by the wire. */
	learnsFromRuns(request: { projectId: string }): Promise<boolean>;
	/** `listKnownLearnings`, bound by the wire. */
	known(request: { projectId: string }): Promise<KnownLearnings>;
	/** Which kept notes the sessions of a run got: the log of `knowledge/kept`, bound by the wire. */
	noteUses(
		projectId: string,
		options: { runId: string; limit: number },
	): Promise<readonly { notes: readonly string[] }[]>;
	/** When the first run of each flow got each kept note: `listNoteMoments` of `knowledge/kept`, bound by the wire. */
	noteMoments(request: { projectId: string }): Promise<NoteMoment[]>;
	/** The runs of a flow before and since a kept note (ADR 49). */
	compareNotes: CompareNotes;
	/** `proposeFromRun`, bound by the wire. */
	proposeFromRun(request: ProposeFromRun): Promise<void>;
};

/** The run to look back at, and its Space. */
export type LookBackAtRun = { spaceId: string; runId: string };

type SpaceRuns = ReturnType<RunsToLearnFrom["space"]>;

/**
 * Looks back at one run that ended (ADR 37), after every look before it.
 * It reads the last 5 runs of the same flow that ended before it, and the
 * last 30 when a person answered a Gate in it (ADR 50). Only a run with a
 * signal is read further: a run without one costs no evidence and no
 * model. A node that fails run after run, and the same answer of a person
 * at a Gate, ask once: not again while the pattern holds, and not while a
 * note for that node is kept or waits. The Learner gets the evidence and
 * gives at most five notes, each for the project, the run's flow or one
 * node of it (ADR 47). A note can also replace or retire a kept note, by
 * the id the evidence gives (ADR 48): one that names a kept note the
 * project does not have is dropped. They wait in the run's own file for
 * a person's Keep or Delete. A test run, a run that did not end and a
 * project that turned it off get nothing.
 */
export const lookBackAtRun =
	(ports: LookBackAtRunPorts) =>
	(request: LookBackAtRun): Promise<RunLookBack> =>
		ports.queue.add(() => look(ports, request));

async function look(
	ports: LookBackAtRunPorts,
	{ spaceId, runId }: LookBackAtRun,
): Promise<RunLookBack> {
	const space = ports.runs.space(spaceId, NIGHT_SHIFT);
	const run = await space.getRun(runId);
	if (run.endedAt === null || run.test !== undefined) return NOTHING;
	if (!(await ports.learnsFromRuns({ projectId: run.projectId }))) {
		return NOTHING;
	}
	const earlier = await earlierOf(space, run);
	const previous = earlier[0] ?? null;
	const found = learningSignals(run, earlier);
	if (found.length === 0) return NOTHING;
	// A pattern asks once: not again while it holds, and not while its node has a note.
	const known = await ports.known({ projectId: run.projectId });
	const signals = signalsToLookAt(
		run,
		found,
		[...known.kept.map((note) => note.scope), ...known.waitingScopes],
		earlier,
	);
	if (signals.length === 0) return NOTHING;

	const signal = AbortSignal.timeout(ports.timeoutMs);
	const transcripts = new Map<string, readonly string[]>();
	const steps = evidenceSteps(signals);
	await transcriptsOf(ports, space, run.id, steps.run, signal, transcripts);
	if (previous) {
		await transcriptsOf(
			ports,
			space,
			previous.id,
			steps.previous,
			signal,
			transcripts,
		);
	}
	const given = await notesGiven(ports, run);
	const effects = await effectsOf(ports, spaceId, run, given);
	const evidence = learningEvidence({
		run,
		earlier,
		signals,
		transcripts,
		known: known.waiting,
		kept: known.kept.map((note) => {
			const effect = effects.get(note.id);
			return {
				...note,
				given: given.has(note.id),
				...(effect ? { effect } : {}),
			};
		}),
	});
	const learned = await ports.learn({
		evidence,
		spaceId,
		projectId: run.projectId,
		runId: run.id,
		signal,
	});
	// Each note for the scope the Learner chose: the run's flow when it chose none.
	const notes = learned.flatMap((note) => {
		const proposed = proposedOf(run, note, known.kept);
		return proposed ? [proposed] : [];
	});
	await ports.proposeFromRun({
		projectId: run.projectId,
		runId: run.id,
		notes,
	});
	return { signals, notes };
}

/** The most sessions of one run whose notes are read. */
const MAX_RUN_SESSIONS = 500;

/** The ids of the kept notes the sessions of the run got. A log that cannot be read gives none. */
async function notesGiven(
	ports: Pick<LookBackAtRunPorts, "noteUses">,
	run: { id: string; projectId: string },
): Promise<Set<string>> {
	const uses = await ports
		.noteUses(run.projectId, { runId: run.id, limit: MAX_RUN_SESSIONS })
		.catch(() => []);
	return new Set(uses.flatMap((use) => use.notes));
}

/**
 * The runs of this run's flow before and since each kept note the run
 * got, by the id of the note. A log or a comparison that cannot be read
 * gives none.
 */
async function effectsOf(
	ports: Pick<LookBackAtRunPorts, "noteMoments" | "compareNotes">,
	spaceId: string,
	run: Pick<EndedRun, "projectId" | "flowName">,
	given: ReadonlySet<string>,
): Promise<Map<string, NoteComparison>> {
	const { projectId, flowName } = run;
	if (flowName === null || given.size === 0) return new Map();
	const effects = await (async () => {
		const moments = (await ports.noteMoments({ projectId })).filter(
			(moment) => moment.flow === flowName && given.has(moment.id),
		);
		return ports.compareNotes(NIGHT_SHIFT, { spaceId, projectId, moments });
	})().catch((): Awaited<ReturnType<CompareNotes>> => ({}));
	return new Map(
		Object.entries(effects).flatMap(([id, of]) => {
			const effect = of.find((each) => each.flow === flowName);
			return effect ? [[id, effect] as const] : [];
		}),
	);
}

/**
 * The runs of the same flow that ended before `run`, newest first, without
 * test runs: the last 5, and the last 30 when a person answered a Gate in
 * `run`, which is what the `same-answer` signal reads. One that cannot be
 * read is left out.
 */
async function earlierOf(space: SpaceRuns, run: EndedRun): Promise<EndedRun[]> {
	if (run.flowName === null) return [];
	const before = runsBefore(
		run,
		await space.listRuns({ projectId: run.projectId, limit: RECENT_RUNS }),
		answeredGates(run).length > 0 ? PATTERN_RUNS - 1 : HISTORY_RUNS,
	);
	const read = await Promise.all(
		before.map((each) => space.getRun(each.id).catch(() => null)),
	);
	return read.filter((each): each is EndedRun => each !== null);
}

/** The ends of the transcripts of `ids`. One that cannot be read has none. */
async function transcriptsOf(
	ports: Pick<LookBackAtRunPorts, "lines">,
	space: SpaceRuns,
	runId: string,
	ids: readonly string[],
	signal: AbortSignal,
	into: Map<string, readonly string[]>,
): Promise<void> {
	for (const stepId of ids) {
		const read = await space
			.stepTranscript(runId, stepId, signal)
			.catch(() => null);
		if (read) into.set(stepId, ports.lines(read.entries, TRANSCRIPT_LINES));
	}
}
