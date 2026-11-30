import {
	type GateRefusal,
	type OpenGate,
	unreachableAnswerText,
	useAnswerGate,
} from "@nightshift/client";
import type { JsonValue } from "@nightshift/flows";
import { useState } from "react";

import { useSignedIn } from "@/features/access";
import type { CheckFailure } from "./answer-check";
import { phoneGateAnswer } from "./gate-via";
import { checkBeforeAnswer } from "./person-check";

export type Problem =
	| { kind: "check"; failure: CheckFailure }
	| { kind: "refused"; refusal: GateRefusal }
	| { kind: "unreachable"; text: { title: string; description: string } }
	| { kind: "failed"; message: string };

export type SentAnswer = {
	choice: string;
	note: string | null;
	data?: JsonValue;
};

export type GoneRefusal = Extract<GateRefusal, "closed" | "not-found">;

export function useGateAnswer(
	gate: OpenGate,
	{
		onSent,
		onGone,
	}: {
		onSent: (answer: SentAnswer) => void;
		onGone: (refusal: GoneRefusal) => void;
	},
) {
	const { host } = useSignedIn();
	const [choice, setChoice] = useState<string | null>(null);
	const [note, setNote] = useState("");
	const [checking, setChecking] = useState(false);
	const [problem, setProblem] = useState<Problem | null>(null);
	const [sent, setSent] = useState<SentAnswer | null>(null);

	const resolve = useAnswerGate(host, {
		onSuccess: (result, input) => {
			if (result.kind === "answered") {
				const answer: SentAnswer = {
					choice: input.choice,
					note: input.note ?? null,
					...(input.data !== undefined ? { data: input.data } : {}),
				};
				setSent(answer);
				onSent(answer);
			} else if (
				result.refusal === "closed" ||
				result.refusal === "not-found"
			) {
				onGone(result.refusal);
			} else {
				setProblem({ kind: "refused", refusal: result.refusal });
			}
		},
		onError: (error) => {
			const unreachable = unreachableAnswerText(error);
			setProblem(
				unreachable
					? { kind: "unreachable", text: unreachable }
					: { kind: "failed", message: error.message },
			);
		},
	});

	const busy = checking || resolve.isPending || sent !== null;

	function choose(name: string) {
		if (busy) return;
		setProblem(null);
		setChoice(name);
	}

	async function checked(): Promise<boolean> {
		setProblem(null);
		setChecking(true);
		const failure = await checkBeforeAnswer(gate).finally(() =>
			setChecking(false),
		);
		if (failure) setProblem({ kind: "check", failure });
		return failure === null;
	}

	async function send() {
		if (busy || choice === null) return;
		if (!(await checked())) return;
		const trimmed = note.trim();
		resolve.mutate(
			phoneGateAnswer({
				runId: gate.runId,
				stepId: gate.stepId,
				choice,
				note: trimmed === "" ? undefined : trimmed,
			}) as unknown as Parameters<typeof resolve.mutate>[0],
		);
	}

	async function sendForm(data: JsonValue) {
		if (busy) return;
		if (!(await checked())) return;
		resolve.mutate(
			phoneGateAnswer({
				runId: gate.runId,
				stepId: gate.stepId,
				choice: "answer",
				data,
			}) as unknown as Parameters<typeof resolve.mutate>[0],
		);
	}

	return {
		choice,
		choose,
		note,
		setNote,
		send,
		sendForm,
		checking,
		sending: resolve.isPending,
		busy,
		problem,
		sent,
	};
}
