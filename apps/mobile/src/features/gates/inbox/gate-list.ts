import {
	type ContextItem,
	deadlineWhen,
	gateOrder,
	gateParts,
	gateRun,
	mayAnswer,
	type OpenGate,
	plainText,
	waitedText,
} from "@nightshift/client";

export function choicesText(count: number): string {
	return count === 1 ? "1 choice" : `${count} choices`;
}

export type GateRowText = {
	overline: string;
	title: string;
	choices: string;
	nodeId: string;
	situation: string;
	waited: string;
	due: string | null;
	pullRequest: boolean;
};

export function gateRowText(
	gate: Pick<
		OpenGate,
		| "question"
		| "projectName"
		| "flowName"
		| "runTitle"
		| "choices"
		| "nodeId"
		| "openedAt"
		| "deadline"
		| "brief"
	>,
	now: number,
): GateRowText {
	const { headline, context, links } = gateParts(gate.question);
	const { flow } = gateRun(gate);
	return {
		overline: `${gate.projectName} · ${flow}`,
		title: plainText(headline),
		choices: choicesText(gate.choices.length),
		nodeId: gate.nodeId,
		situation: firstLine(gate.brief?.situation ?? "") || firstText(context),
		waited: waitedText(now - gate.openedAt),
		due: gate.deadline ? dueText(gate.deadline.at, now) : null,
		pullRequest: links.some((link) => link.kind === "pull"),
	};
}

function firstLine(text: string): string {
	const line = text.split("\n").find((part) => part.trim() !== "");
	return line ? plainText(line) : "";
}

function firstText(context: readonly ContextItem[]): string {
	for (const item of context) {
		if (item.kind !== "text" || item.label !== null) continue;
		const line = firstLine(item.value);
		if (line) return line;
	}
	return "";
}

function dueText(at: number, now: number): string {
	const { time, day } = deadlineWhen(at, now);
	return `by ${time}${day}`;
}

export function nextGate<
	G extends Pick<
		OpenGate,
		| "runId"
		| "stepId"
		| "openedAt"
		| "urgency"
		| "deadline"
		| "canAnswer"
		| "answerPending"
	>,
>(gates: readonly G[], current: Pick<OpenGate, "runId" | "stepId">): G | null {
	return (
		gateOrder(gates).find(
			(gate) =>
				mayAnswer(gate) &&
				(gate.runId !== current.runId || gate.stepId !== current.stepId),
		) ?? null
	);
}
