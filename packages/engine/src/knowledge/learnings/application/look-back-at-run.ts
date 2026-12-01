import type { LearningMode } from "@nightshift/flows";
import {
	type Actor,
	type KnowledgeUseEvent,
	NIGHT_SHIFT,
} from "../../../contract";
import type { TranscriptEntry } from "../../../log";
import { PATTERN_RUNS } from "../../../run-status";
import type { NoteMoment } from "../../kept";
import type { KnowledgeReconciler } from "../../sync";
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
import { readOutsideText } from "../domain/route";
import { proposedOf, signalsToLookAt } from "../domain/scope";
import { answeredGates, learningSignals } from "../domain/signals";
import type { FiledLearnedNotes, FileLearnedNotes } from "./file-learned-notes";
import type { KnownLearnings } from "./list-known-learnings";
import type { AskLearner, CompareNotes, RunsToLearnFrom } from "./ports";

export type LookBackAtRunPorts = {
	runs: Pick<RunsToLearnFrom, "space">;
	learn: AskLearner;
	lines: (entries: readonly TranscriptEntry[], max: number) => string[];
	timeoutMs: number;
	queue: LookQueue;
	learningMode(request: { projectId: string }): Promise<LearningMode>;
	known(request: { projectId: string }): Promise<KnownLearnings>;
	noteUses(
		projectId: string,
		options: { runId: string; limit: number },
	): Promise<readonly { notes: readonly string[] }[]>;
	noteMoments(
		actor: Actor,
		request: { spaceId: string; projectId: string },
	): Promise<NoteMoment[]>;
	compareNotes: CompareNotes;
	holds: Pick<KnowledgeReconciler, "startStep">;
	file(request: FileLearnedNotes): Promise<FiledLearnedNotes>;
	outsideKnowledge(request: { projectId: string }): Promise<boolean>;
	note(runId: string, event: KnowledgeUseEvent): Promise<void>;
};

export type LookBackAtRun = { spaceId: string; runId: string };

type SpaceRuns = ReturnType<RunsToLearnFrom["space"]>;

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
	const mode = await ports.learningMode({ projectId: run.projectId });
	if (mode === "off") return NOTHING;
	const earlier = await earlierOf(space, run);
	const previous = earlier[0] ?? null;
	const found = learningSignals(run, earlier);
	if (found.length === 0) return NOTHING;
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
	const notes = learned.flatMap((note) => {
		const proposed = proposedOf(run, note, known.kept);
		return proposed ? [proposed] : [];
	});
	if (notes.length === 0) return { signals, notes };
	const readOutside =
		mode === "auto" ? await runReadOutside(ports, space, run, signal) : false;
	const hold = await ports.holds.startStep(run.projectId);
	let changes: FiledLearnedNotes["changes"] = [];
	try {
		({ changes } = await ports.file({
			projectId: run.projectId,
			step: { runId: run.id },
			notes,
			by: "run",
			readOutside,
		}));
	} finally {
		await hold.done();
	}
	for (const use of changes) {
		await ports
			.note(run.id, { type: "knowledge", projectId: run.projectId, use })
			.catch((error: unknown) => {
				console.warn("A change of a note was not logged:", error);
			});
	}
	return { signals, notes };
}

async function runReadOutside(
	ports: Pick<LookBackAtRunPorts, "outsideKnowledge">,
	space: SpaceRuns,
	run: Pick<EndedRun, "id" | "steps" | "projectId">,
	signal: AbortSignal,
): Promise<boolean> {
	const outsideKnowledge = await ports
		.outsideKnowledge({ projectId: run.projectId })
		.catch(() => true);
	for (const step of run.steps) {
		const read = await space
			.stepTranscript(run.id, step.id, signal)
			.catch(() => null);
		if (
			!read ||
			readOutsideText(
				read.entries.map((entry) => entry.event),
				{ outsideKnowledge },
			)
		) {
			return true;
		}
	}
	return false;
}

const MAX_RUN_SESSIONS = 500;

async function notesGiven(
	ports: Pick<LookBackAtRunPorts, "noteUses">,
	run: { id: string; projectId: string },
): Promise<Set<string>> {
	const uses = await ports
		.noteUses(run.projectId, { runId: run.id, limit: MAX_RUN_SESSIONS })
		.catch(() => []);
	return new Set(uses.flatMap((use) => use.notes));
}

async function effectsOf(
	ports: Pick<LookBackAtRunPorts, "noteMoments" | "compareNotes">,
	spaceId: string,
	run: Pick<EndedRun, "projectId" | "flowName">,
	given: ReadonlySet<string>,
): Promise<Map<string, NoteComparison>> {
	const { projectId, flowName } = run;
	if (flowName === null || given.size === 0) return new Map();
	const effects = await (async () => {
		const moments = (
			await ports.noteMoments(NIGHT_SHIFT, { spaceId, projectId })
		).filter((moment) => moment.flow === flowName && given.has(moment.id));
		return ports.compareNotes(NIGHT_SHIFT, { spaceId, projectId, moments });
	})().catch((): Awaited<ReturnType<CompareNotes>> => ({}));
	return new Map(
		Object.entries(effects).flatMap(([id, of]) => {
			const effect = of.find((each) => each.flow === flowName);
			return effect ? [[id, effect] as const] : [];
		}),
	);
}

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
