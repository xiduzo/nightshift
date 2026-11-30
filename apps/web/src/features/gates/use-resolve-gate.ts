import {
	gateRefusalText,
	unreachableAnswerText,
	useAnswerGate,
} from "@nightshift/client";
import { toast } from "sonner";

import { outcomeLabel } from "@/features/flows";
import { orpc } from "@/shared/api";
import { webGateAnswer } from "./gate-via";

export function useResolveGate({
	runTitle,
	walkerName,
}: {
	runTitle?: string;
	walkerName?: string;
} = {}) {
	const resolve = useAnswerGate(
		{ orpc },
		{
			onSuccess: (result, input) => {
				if (result.kind === "refused") {
					const { title, description } = gateRefusalText(result.refusal);
					if (result.refusal === "closed" || result.refusal === "not-found") {
						toast(title, { description });
					} else {
						toast.error(title, { description });
					}
					return;
				}
				const said =
					input.data === undefined
						? `Answered ${outcomeLabel(input.choice)}`
						: "Answer sent";
				toast.success(`${said}${runTitle ? ` · ${runTitle}` : ""}`, {
					description: walkerName
						? `Sent to ${walkerName}. The run continues when ${walkerName} is online.`
						: "The run continues.",
				});
			},
			onError: (error) => {
				const unreachable = unreachableAnswerText(error);
				if (unreachable) {
					toast.error(unreachable.title, {
						description: unreachable.description,
					});
					return;
				}
				toast.error("Your answer was not sent", { description: error.message });
			},
		},
	);
	const mutate: typeof resolve.mutate = (input, options) =>
		resolve.mutate(webGateAnswer(input) as typeof input, options);
	const mutateAsync: typeof resolve.mutateAsync = (input, options) =>
		resolve.mutateAsync(webGateAnswer(input) as typeof input, options);
	return { ...resolve, mutate, mutateAsync };
}
