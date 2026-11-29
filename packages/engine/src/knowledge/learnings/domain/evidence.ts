import type { Flow } from "@nightshift/flows";
import { iso } from "@nightshift/time";
import { HISTORY_RUNS } from "./look-back";
import { type KnownKept, knownLine } from "./scope";
import {
	answeredGates,
	failedAt,
	type LearningRun,
	type LearningSignal,
	type LearningStep,
} from "./signals";

/**
 * What the Learner reads of a run (ADR 37): Markdown, bounded in size.
 * The run's facts (its flow, status and steps), why it is worth a look
 * (its signals), what went wrong and the end of those steps' transcripts,
 * what fixed it, what a person answered and why, the run before when a
 * signal names it, the last 5 runs of the flow before it in one line each
 * (ADR 50), and the learnings the project has, so the Learner does not
 * propose them again: the kept notes with their ids, which of them the
 * agents of this run got (ADR 48) and how the runs of the flow went before
 * and since each of those (ADR 49), then the notes that wait. Pure: the
 * caller reads the transcripts.
 */

/** The most characters of the whole evidence. */
export const MAX_EVIDENCE_CHARS = 24_000;

/** The parts' limits, so no part crowds out the others. */
const LIMITS = {
	/** Steps the list of steps names. The rest are counted. */
	steps: 40,
	/** Steps that went wrong with their transcript: the signals' first. */
	failures: 3,
	/** Characters of an error, a note, a summary or a reason. */
	text: 600,
	/** Lines and characters of the end of one transcript. */
	transcriptLines: 60,
	transcriptChars: 4_000,
	/** Characters of one line of the runs before, and of all of them. */
	historyLine: 400,
	history: 2_400,
	/** Characters of the notes people kept. */
	kept: 4_000,
	/** Characters of the notes that wait. */
	known: 2_000,
};

/**
 * The runs of a flow before and since a kept note (ADR 49), as the
 * evidence reads them: the counts of each side, whether they are too few
 * to compare (`few`), and whether the flow changed in that time too.
 */
export type NoteComparison = {
	flow: string;
	verdict: string;
	flowChanged: boolean;
	before: { runs: number; finished: number };
	after: { runs: number; finished: number };
};

/** The last lines of each step's transcript, by the step's id: what the caller read. */
export type StepTranscripts = ReadonlyMap<string, readonly string[]>;

export type LearningEvidenceInput = {
	run: LearningRun;
	/**
	 * The runs of the same flow that ended before it, newest first. The
	 * first is the run before, which a signal can name. The evidence lists
	 * the first 5.
	 */
	earlier: readonly (LearningRun & { createdAt: number })[];
	signals: readonly LearningSignal[];
	/** The ends of the transcripts of the steps the signals name, of both runs. */
	transcripts: StepTranscripts;
	/** The notes that wait for a person, newest first, each with its scope in front. */
	known: readonly string[];
	/**
	 * The notes people kept. `given`: a session of this run got the note in
	 * its brief. `effect`: the runs of this flow before and since the note.
	 */
	kept: readonly (KnownKept & { given: boolean; effect?: NoteComparison })[];
};

/** What the evidence writes after the id of a kept note that the agents of the run got. */
const GIVEN_MARK = "given to this run";

const cut = (text: string, max: number) => {
	const flat = text.trim();
	return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

/** The node's label in the flows of the run, else its id. */
function labelOf(run: LearningRun, nodeId: string): string {
	const flows: Flow[] = [run.flow, ...Object.values(run.calledFlows)];
	for (const flow of flows) {
		const node = flow.nodes.find((each) => each.id === nodeId);
		if (node) return node.label ? `${node.label} (${nodeId})` : nodeId;
	}
	return nodeId;
}

/** What a step reported in words: its summary, note or log tail. */
function saidOf(step: LearningStep): string | null {
	for (const field of ["summary", "note", "log_tail"]) {
		const value = step.outputs[field];
		if (typeof value === "string" && value.trim() !== "") return value;
	}
	return null;
}

/** One line of the list of steps. */
function stepLine(run: LearningRun, step: LearningStep): string {
	const parts = [
		`- ${labelOf(run, step.nodeId)}, ${step.nodeType}, try ${step.visit}: ${step.outcome ?? "did not end"}.`,
	];
	if (step.error) parts.push(`Error: ${cut(step.error, 200)}`);
	return parts.join(" ");
}

/** The steps, at most `LIMITS.steps`: the first and the last when there are more. */
function stepList(run: LearningRun): string[] {
	const { steps } = run;
	if (steps.length <= LIMITS.steps) {
		return steps.map((step) => stepLine(run, step));
	}
	const head = Math.floor(LIMITS.steps / 4);
	const tail = LIMITS.steps - head;
	return [
		...steps.slice(0, head).map((step) => stepLine(run, step)),
		`- … ${steps.length - LIMITS.steps} more steps …`,
		...steps.slice(-tail).map((step) => stepLine(run, step)),
	];
}

/** Why the run is worth a look, in words. */
function signalLine(
	run: LearningRun,
	previous: LearningRun | null,
	signal: LearningSignal,
): string {
	const label = labelOf(run, signal.nodeId);
	switch (signal.kind) {
		case "fixed":
			return `- The step ${label} failed, and a later try of it worked.`;
		case "fixed-since":
			return `- The run before failed at ${previous ? labelOf(previous, signal.nodeId) : label}. This run passed it.`;
		case "same-failure":
			return `- This run failed at ${label}, as the run before did.`;
		case "asked":
			return `- The step ${label} needed a person.`;
		case "gate-reason":
			return `- A person answered ${label} and wrote why.`;
		case "repeated-failure":
			return `- ${label} failed in ${signal.times} of the last ${signal.of} runs of this flow, this run included.`;
		case "same-answer":
			return `- At ${label}, a person chose "${cut(signal.choice, 80)}" ${signal.times} of the ${signal.of} times a person answered in the last runs of this flow.`;
	}
}

/** When a run started, to the minute, in UTC. */
const when = (at: number) => `${iso(at).slice(0, 16).replace("T", " ")} UTC`;

/** One run before in one line: when, how it ended, where it failed, who answered what. */
function historyLine(run: LearningRun & { createdAt: number }): string {
	const parts = [`- ${when(run.createdAt)}: ${run.status}.`];
	const failed = failedAt(run);
	if (failed) {
		const error = failed.error ? `: ${cut(failed.error, 120)}` : "";
		parts.push(`Failed at ${labelOf(run, failed.nodeId)}${error}.`);
	}
	for (const gate of answeredGates(run)) {
		const note = gate.outputs.note;
		const why =
			typeof note === "string" && note.trim() !== ""
				? ` and wrote: "${cut(note, 100)}"`
				: "";
		parts.push(
			`A person chose "${cut(gate.outcome ?? "", 40)}" at ${labelOf(run, gate.nodeId)}${why}.`,
		);
	}
	return cut(parts.join(" "), LIMITS.historyLine);
}

/** The runs before, newest first: at most 5 lines, and at most `LIMITS.history` characters. */
function historyLines(earlier: LearningEvidenceInput["earlier"]): string[] {
	const lines: string[] = [];
	let size = 0;
	for (const run of earlier.slice(0, HISTORY_RUNS)) {
		const line = historyLine(run);
		if (size + line.length > LIMITS.history) break;
		lines.push(line);
		size += line.length + 1;
	}
	return lines;
}

/** How the runs of the flow went before and since a kept note, in a few words (ADR 49). */
function effectWords(effect: NoteComparison): string {
	const { before, after } = effect;
	const counts =
		effect.verdict === "few"
			? `too few runs of this flow to compare: ${after.runs} since this note, ${before.runs} before`
			: `since this note ${after.finished} of ${after.runs} runs of this flow finished, before ${before.finished} of ${before.runs}`;
	return effect.flowChanged ? `${counts}, and the flow changed too` : counts;
}

/** One step that went wrong or that fixed it: its words, its error and its transcript's end. */
function stepBlock(
	run: LearningRun,
	step: LearningStep,
	heading: string,
	transcripts: StepTranscripts,
): string[] {
	const lines = [
		`### ${heading}: ${labelOf(run, step.nodeId)}, try ${step.visit}`,
		"",
		`Outcome: ${step.outcome ?? "did not end"}.`,
	];
	if (step.error) lines.push(`Error: ${cut(step.error, LIMITS.text)}`);
	const said = saidOf(step);
	if (said) lines.push(`It reported: ${cut(said, LIMITS.text)}`);
	const transcript = transcripts.get(step.id) ?? [];
	if (transcript.length > 0) {
		let tail = transcript.slice(-LIMITS.transcriptLines).join("\n");
		if (tail.length > LIMITS.transcriptChars) {
			tail = `…${tail.slice(-(LIMITS.transcriptChars - 1))}`;
		}
		lines.push("", "The end of its transcript:", "", "```text", tail, "```");
	}
	lines.push("");
	return lines;
}

const stepOf = (run: LearningRun, id: string) =>
	run.steps.find((step) => step.id === id) ?? null;

/** The notes people kept, one line each: its id, whether this run got it, its scope and its words. */
function keptLines(kept: LearningEvidenceInput["kept"]): string[] {
	// What the run got comes first: the limit never cuts it before the rest.
	return [...kept]
		.sort((a, b) => Number(b.given) - Number(a.given))
		.map((note) => {
			const marks = [
				...(note.given ? [GIVEN_MARK] : []),
				...(note.effect ? [effectWords(note.effect)] : []),
			];
			return `${note.id}${marks.length > 0 ? ` (${marks.join("; ")})` : ""}: ${knownLine(note.text, note.scope)}`;
		});
}

/** A list of notes, at most `max` characters. */
function knownList(known: readonly string[], max: number): string[] {
	const lines: string[] = [];
	let size = 0;
	for (const note of known) {
		const line = `- ${cut(note, 400)}`;
		if (size + line.length > max) {
			lines.push(`- … ${known.length - lines.length} more`);
			break;
		}
		lines.push(line);
		size += line.length + 1;
	}
	return lines;
}

/** The evidence of one run, at most `MAX_EVIDENCE_CHARS` characters. */
export function learningEvidence(input: LearningEvidenceInput): string {
	const { run, earlier, signals, transcripts, known, kept } = input;
	const previous = earlier[0] ?? null;
	const out: string[] = [
		"# The run",
		"",
		`Flow: ${run.flowName ?? "a quick run"}. Status: ${run.status}.`,
	];
	if (run.reason) out.push(`Why it ended so: ${cut(run.reason, LIMITS.text)}`);
	out.push(
		"",
		"## Why Night Shift looks at it",
		"",
		...signals.map((signal) => signalLine(run, previous, signal)),
		"",
		"## Its steps, in order",
		"",
		...stepList(run),
		"",
	);
	const history = historyLines(earlier);
	if (history.length > 0) {
		out.push(
			"## The runs of this flow before it, newest first",
			"",
			...history,
			"",
		);
	}

	const answers = signals.filter(
		(signal) => signal.kind === "gate-reason" || signal.kind === "same-answer",
	);
	if (answers.length > 0) {
		out.push("## What a person answered, and why", "");
		for (const answer of answers) {
			const step = stepOf(run, answer.stepId);
			const question = step?.gate ? cut(step.gate.question, 300) : null;
			const asked = `- ${labelOf(run, answer.nodeId)}${question ? ` asked: "${question}"` : ""}.`;
			out.push(
				answer.kind === "gate-reason"
					? `${asked} The person chose "${answer.choice}" and wrote: "${cut(answer.note, LIMITS.text)}"`
					: `${asked} A person chose "${cut(answer.choice, 80)}" ${answer.times} of the ${answer.of} times a person answered there in the last runs. In this run: "${cut(step?.outcome ?? "", 80)}".`,
			);
		}
		out.push("");
	}

	const wrong: { run: LearningRun; step: LearningStep; heading: string }[] = [];
	const fixes: LearningStep[] = [];
	for (const signal of signals) {
		if (signal.kind === "fixed") {
			const failed = stepOf(run, signal.failedStepId);
			const fixed = stepOf(run, signal.fixedStepId);
			if (failed) wrong.push({ run, step: failed, heading: "Failed" });
			if (fixed) fixes.push(fixed);
		} else if (signal.kind === "repeated-failure") {
			const failed = stepOf(run, signal.stepId);
			if (failed && !wrong.some((each) => each.step === failed)) {
				wrong.push({ run, step: failed, heading: "Failed" });
			}
		} else if (signal.kind === "same-failure") {
			const failed = stepOf(run, signal.stepId);
			if (failed) wrong.push({ run, step: failed, heading: "Failed" });
			const before = previous && stepOf(previous, signal.previousStepId);
			if (previous && before) {
				wrong.push({
					run: previous,
					step: before,
					heading: "Failed in the run before",
				});
			}
		} else if (signal.kind === "fixed-since") {
			const before = previous && stepOf(previous, signal.previousStepId);
			if (previous && before) {
				wrong.push({
					run: previous,
					step: before,
					heading: "Failed in the run before",
				});
			}
			const fixed = stepOf(run, signal.fixedStepId);
			if (fixed) fixes.push(fixed);
		} else if (signal.kind === "asked") {
			const asked = stepOf(run, signal.stepId);
			if (asked) wrong.push({ run, step: asked, heading: "Needed a person" });
		}
	}
	if (wrong.length > 0) {
		out.push("## What went wrong", "");
		for (const { run: of, step, heading } of wrong.slice(0, LIMITS.failures)) {
			out.push(...stepBlock(of, step, heading, transcripts));
		}
	}
	if (fixes.length > 0) {
		out.push("## What worked", "");
		for (const step of fixes.slice(0, LIMITS.failures)) {
			out.push(...stepBlock(run, step, "Worked", new Map()));
		}
	}

	out.push("## The notes people kept", "");
	if (kept.length > 0) {
		out.push(
			`Each line starts with the id of the note. "${GIVEN_MARK}": the agents of this run got the note before they started. A note the run got can also say how many runs of this flow finished since the first run that got it, and before.`,
			"",
			...knownList(keptLines(kept), LIMITS.kept),
		);
	} else out.push("None yet.");
	out.push("", "## The notes that wait for a person", "");
	out.push(...(known.length > 0 ? knownList(known, LIMITS.known) : ["None."]));
	const text = out.join("\n").trimEnd();
	return text.length > MAX_EVIDENCE_CHARS
		? `${text.slice(0, MAX_EVIDENCE_CHARS - 1)}…`
		: text;
}

/** The steps whose transcript the evidence shows: those that went wrong, of both runs. */
export function evidenceSteps(signals: readonly LearningSignal[]): {
	run: string[];
	previous: string[];
} {
	const run: string[] = [];
	const previous: string[] = [];
	for (const signal of signals) {
		if (signal.kind === "fixed") run.push(signal.failedStepId);
		if (signal.kind === "asked") run.push(signal.stepId);
		if (signal.kind === "repeated-failure") run.push(signal.stepId);
		if (signal.kind === "same-failure") {
			run.push(signal.stepId);
			previous.push(signal.previousStepId);
		}
		if (signal.kind === "fixed-since") previous.push(signal.previousStepId);
	}
	const first = (ids: string[]) => [...new Set(ids)].slice(0, LIMITS.failures);
	return { run: first(run), previous: first(previous) };
}
