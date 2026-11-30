import {
	isLearningScope,
	type LearningScope,
	type NoteChange,
	PROJECT_SCOPE,
	type ProposedNote,
} from "@nightshift/flows";
import {
	type LearningRun,
	type LearningSignal,
	patternHeldBefore,
} from "./signals";

/**
 * The scope of a learning (ADR 47), as the look back at a run decides it:
 * the scope of a note the Learner proposes, and how a note says its scope
 * to the Learner. The names and the folders are in `flows`
 * (`learning-scope.ts`). Whether a project has what a scope names is in
 * `knowledge/kept` (`scopeExists`).
 */

/** A note as the Learner gives it: its text, and how far it holds. */
export type LearnedNote = {
	text: string;
	/** `node`: one node of the run's flow, named in `node`. Absent: the flow of the run. */
	scope?: "project" | "flow" | "node";
	/** The id of that node, as the evidence names it. */
	node?: string;
	/**
	 * The kept note it replaces or retires, by the id the evidence gives
	 * (ADR 48). For `retires`, `text` is one sentence that says why.
	 */
	change?: NoteChange;
};

/** A kept note as the Learner reads it: its id, its words and its scope. */
export type KnownKept = { id: string; text: string; scope: LearningScope };

/**
 * The scope of a note the Learner proposes for a run: the project, the
 * flow the run started from (also when it says nothing), or one node of
 * that flow. A node is found among the run's steps, so its path leads
 * through the Subflow nodes it ran in. A node the run has no step of gives
 * the flow. A quick run has no flow: its notes are of the project.
 */
export function learnedScope(
	run: Pick<LearningRun, "flowName" | "steps">,
	learned: Pick<LearnedNote, "scope" | "node">,
): LearningScope {
	const { flowName: flow, steps } = run;
	if (flow === null || learned.scope === "project") return PROJECT_SCOPE;
	const ofFlow: LearningScope = { kind: "flow", flow };
	if (!isLearningScope(ofFlow)) return PROJECT_SCOPE;
	if (learned.scope !== "node" || learned.node === undefined) return ofFlow;
	const step = steps.find((each) => each.nodeId === learned.node);
	if (!step) return ofFlow;
	const path = [step.nodeId];
	let parent = step.scope?.parentStepId;
	while (parent !== undefined) {
		const above = steps.find((each) => each.id === parent);
		if (!above || path.length > steps.length) return ofFlow;
		path.unshift(above.nodeId);
		parent = above.scope?.parentStepId;
	}
	const ofNode: LearningScope = { kind: "node", flow, node: path.join("/") };
	return isLearningScope(ofNode) ? ofNode : ofFlow;
}

/**
 * The signals of a run that are worth a look (ADR 50). A pattern asks the
 * Learner once, and not for each later run while it holds. So a
 * `repeated-failure` or a `same-answer` signal is held back:
 *
 * - when a note is kept or waits for its node: the failing node, or the
 *   node of the Gate. A retired note is no note.
 * - when the pattern already held before this run (`patternHeldBefore`):
 *   an earlier look asked about it. This also holds when the Learner
 *   proposed no note then, and when a person deleted or retired the note.
 *
 * A `same-failure` signal for the step of a `repeated-failure` that is
 * held back goes with it: it is the same failure. Every other signal
 * stays. `noted`: the scope of each note that is kept or that waits.
 * `earlier`: the runs of the same flow before `run`, newest first.
 */
export function signalsToLookAt(
	run: LearningRun,
	signals: readonly LearningSignal[],
	noted: readonly LearningScope[],
	earlier: readonly LearningRun[],
): LearningSignal[] {
	const hasNote = (nodeId: string) => {
		const of = learnedScope(run, { scope: "node", node: nodeId });
		return (
			of.kind === "node" &&
			noted.some(
				(scope) =>
					scope.kind === "node" &&
					scope.flow === of.flow &&
					scope.node === of.node,
			)
		);
	};
	const held = new Set(
		signals.filter(
			(signal) =>
				(signal.kind === "repeated-failure" || signal.kind === "same-answer") &&
				(hasNote(signal.nodeId) || patternHeldBefore(run, signal, earlier)),
		),
	);
	const failing = new Set(
		[...held].flatMap((signal) =>
			signal.kind === "repeated-failure" ? [signal.stepId] : [],
		),
	);
	return signals.filter(
		(signal) =>
			!held.has(signal) &&
			!(signal.kind === "same-failure" && failing.has(signal.stepId)),
	);
}

/**
 * A note of the Learner as it waits for a person, or null: it names a
 * kept note the project does not have, so it is dropped. A new note has
 * the scope the Learner chose (`learnedScope`). A note that replaces a
 * kept note has the scope of that note. A note that retires one needs no
 * scope: nothing of it is kept.
 */
export function proposedOf(
	run: Pick<LearningRun, "flowName" | "steps">,
	learned: LearnedNote,
	kept: readonly KnownKept[],
): ProposedNote | null {
	const { text, change } = learned;
	if (!change) return { text, scope: learnedScope(run, learned) };
	const target = kept.find((note) => note.id === change.id);
	if (!target) return null;
	return change.kind === "retires"
		? { text, change }
		: { text, scope: target.scope, change };
}

/** A note with its scope in front, as the Learner reads the notes the project has. */
export function knownLine(text: string, scope: LearningScope): string {
	switch (scope.kind) {
		case "project":
			return text;
		case "flow":
			return `[flow ${scope.flow}] ${text}`;
		case "node":
			return `[node ${scope.node} of flow ${scope.flow}] ${text}`;
	}
}
