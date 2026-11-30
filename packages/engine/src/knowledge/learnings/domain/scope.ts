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

export type LearnedNote = {
	text: string;
	scope?: "project" | "flow" | "node";
	node?: string;
	change?: NoteChange;
};

export type KnownKept = { id: string; text: string; scope: LearningScope };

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
