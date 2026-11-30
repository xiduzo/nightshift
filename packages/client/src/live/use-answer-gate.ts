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
			onSuccess: (result, input, onMutateResult, context) => {
				const done = options.onSuccess?.(
					result,
					input,
					onMutateResult,
					context,
				);
				live.gateAnswered(input, result);
				return done;
			},
		}),
	);
}
