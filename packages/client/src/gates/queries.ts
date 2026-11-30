import type { UseMutationOptions } from "@tanstack/react-query";

import type { ApiQueryUtils } from "../api";
import { answerGate, type GateAnswer, type GateAnswerResult } from "./answer";

export function createGateQueries(orpc: ApiQueryUtils) {
	return {
		all: () => orpc.gates.key(),
		open: () => ({
			...orpc.gates.list.queryOptions(),
			refetchOnWindowFocus: "always" as const,
			meta: { quietErrors: true },
		}),
		answered: () => ({
			...orpc.gates.answered.queryOptions(),
			meta: { quietErrors: true },
		}),
	};
}

type AnswerOptions = UseMutationOptions<GateAnswerResult, Error, GateAnswer>;

export function createGateMutations(orpc: ApiQueryUtils) {
	return {
		answer: (
			options: Omit<AnswerOptions, "mutationKey" | "mutationFn"> = {},
		): AnswerOptions => ({
			...options,
			mutationKey: orpc.gates.resolve.mutationKey(),
			mutationFn: (input) =>
				answerGate({ gates: { resolve: orpc.gates.resolve.call } }, input),
		}),
	};
}
