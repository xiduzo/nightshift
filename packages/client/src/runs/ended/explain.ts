import type { ExplainRequest, ExplanationEvent } from "@nightshift/flows";

export type ExplainClient = {
	assistant: {
		explain: (
			input: ExplainRequest,
			options: { signal?: AbortSignal },
		) => Promise<AsyncIterable<ExplanationEvent>>;
	};
};

export const NO_EXPLANATION = "The agent stopped without an answer. Ask again.";

export type ExplainPick = Omit<ExplainRequest, "runId">;

export async function explainRun(
	client: ExplainClient,
	runId: string,
	options: {
		signal?: AbortSignal;
		onActivity?: (text: string) => void;
		pick?: ExplainPick;
	} = {},
): Promise<string> {
	const events = await client.assistant.explain(
		{ ...options.pick, runId },
		options.signal ? { signal: options.signal } : {},
	);
	let answer: string | null = null;
	for await (const event of events) {
		if (event.type === "activity") options.onActivity?.(event.text);
		else if (event.type === "answer") answer = event.answer;
		else if (event.type === "error") throw new Error(event.message);
		else if (event.type === "done") break;
	}
	if (answer === null) throw new Error(NO_EXPLANATION);
	return answer;
}

export function askWhyMutation(client: ExplainClient, runId: string) {
	return {
		mutationKey: ["assistant", "explain", { runId }] as const,
		mutationFn: () => explainRun(client, runId),
		retry: false as const,
	};
}
