import { type UseMutationOptions, useMutation } from "@tanstack/react-query";

import {
	createGateMutations,
	type GateAnswer,
	type GateAnswerResult,
} from "../gates";
import { type HostApi, useLiveCache } from "./use-live-cache";

type AnswerOptions = Omit<
	UseMutationOptions<GateAnswerResult, Error, GateAnswer>,
	"mutationKey" | "mutationFn"
>;

export function useAnswerGate(
	host: Pick<HostApi, "orpc">,
	options: AnswerOptions = {},
) {
	const live = useLiveCache(host.orpc);
	return useMutation(
		createGateMutations(host.orpc).answer({
			...options,
			onMutate: (input, context) => {
				live.gateAnswering(input);
				return options.onMutate?.(input, context);
			},
			onSuccess: (result, input, onMutateResult, context) => {
				live.gateAnswered(input, result);
				return options.onSuccess?.(result, input, onMutateResult, context);
			},
			onError: (error, input, onMutateResult, context) => {
				live.gateNotAnswered(input);
				return options.onError?.(error, input, onMutateResult, context);
			},
		}),
	);
}
