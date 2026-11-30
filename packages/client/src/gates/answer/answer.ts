import { ORPCError } from "@orpc/client";

import { type ApiClient, type ApiInputs, isHostUnreachable } from "../../api";
import { mayAnswer, type OpenGate } from "../inbox";

export type GateAnswer = ApiInputs["gates"]["resolve"];

export type AnswerDraft = { choice: string | null; note: string };

export function maySend(
	gate: Pick<OpenGate, "canAnswer" | "answerPending" | "choices">,
	draft: AnswerDraft,
): boolean {
	const chosen = gate.choices.find((choice) => choice.name === draft.choice);
	return (
		mayAnswer(gate) &&
		chosen !== undefined &&
		(!chosen.needsNote || draft.note.trim() !== "")
	);
}

export type GateRefusal = "closed" | "forbidden" | "needs-app" | "not-found";

export type GateAnswerResult =
	| { kind: "answered" }
	| { kind: "refused"; refusal: GateRefusal };

export type GateAnswerClient = {
	gates: { resolve: ApiClient["gates"]["resolve"] };
};

const REFUSALS = new Map<string, GateRefusal>([
	["GATE_CLOSED", "closed"],
	["FORBIDDEN", "forbidden"],
	["NEEDS_APP", "needs-app"],
	["NOT_FOUND", "not-found"],
]);

export function gateRefusalOf(error: unknown): GateRefusal | null {
	if (!(error instanceof ORPCError) || !error.defined) return null;
	return REFUSALS.get(error.code) ?? null;
}

export function leavesInbox(result: GateAnswerResult): boolean {
	return (
		result.kind === "answered" ||
		result.refusal === "closed" ||
		result.refusal === "not-found"
	);
}

export async function answerGate(
	client: GateAnswerClient,
	answer: GateAnswer,
): Promise<GateAnswerResult> {
	try {
		await client.gates.resolve(answer);
		return { kind: "answered" };
	} catch (error) {
		const refusal = gateRefusalOf(error);
		if (refusal === null) throw error;
		return { kind: "refused", refusal };
	}
}

export function gateRefusalText(refusal: GateRefusal): {
	title: string;
	description: string;
} {
	switch (refusal) {
		case "closed":
			return {
				title: "This Gate does not wait anymore",
				description:
					"Someone answered it, or its run ended. Night Shift did not send your answer.",
			};
		case "forbidden":
			return {
				title: "Your answer was not sent",
				description:
					"Your role in this Space does not let you answer Gates. Ask an owner or admin of the Space.",
			};
		case "needs-app":
			return {
				title: "Answer this Gate in the app",
				description: "Open the Gate to answer it.",
			};
		case "not-found":
			return {
				title: "Your answer was not sent",
				description:
					"This Gate is not in one of your Spaces. Your inbox shows the Gates that wait for you.",
			};
	}
}

export function unreachableAnswerText(
	error: unknown,
): { title: string; description: string } | null {
	if (!isHostUnreachable(error)) return null;
	return {
		title: "Night Shift cannot reach the Host of this Space",
		description:
			"Night Shift did not send your answer. The Gate still waits. Try again later.",
	};
}
