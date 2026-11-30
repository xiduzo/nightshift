import type { ChatEvent, ChatRequest } from "@nightshift/flows";
import { followStream, type StreamEnd } from "../stream";

export type ChatClient = {
	assistant: {
		chat: (
			input: ChatRequest,
			options: { signal: AbortSignal },
		) => Promise<AsyncIterable<ChatEvent>>;
	};
};

export const NO_ANSWER =
	"The agent stopped without an answer. Send your message again.";

export async function followChat({
	client,
	request,
	signal,
	onEvent,
}: {
	client: ChatClient;
	request: ChatRequest;
	signal: AbortSignal;
	onEvent: (event: ChatEvent) => void;
}): Promise<StreamEnd> {
	const end = await followStream(
		() => client.assistant.chat(request, { signal }),
		signal,
		onEvent,
	);
	return end.kind === "broken"
		? { kind: "broken", message: end.message ?? NO_ANSWER }
		: end;
}
