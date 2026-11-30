import type {
	Suggestion,
	SuggestionEvent,
	SuggestionRequest,
} from "@nightshift/flows";
import { followStream } from "../stream";

export type SuggestionResult =
	| { ok: true; suggestion: Suggestion }
	| { ok: false; message: string };

export type SuggestClient = {
	assistant: {
		suggest: (
			input: SuggestionRequest,
			options: { signal: AbortSignal },
		) => Promise<AsyncIterable<SuggestionEvent>>;
	};
};

export const NO_SUGGESTION =
	"The agent stopped without a suggestion. Try again, or say more about what you want.";

export async function followSuggestion({
	client,
	request,
	signal,
	onActivity,
}: {
	client: SuggestClient;
	request: SuggestionRequest;
	signal: AbortSignal;
	onActivity: (text: string) => void;
}): Promise<SuggestionResult> {
	let suggestion: Suggestion | null = null;
	const end = await followStream(
		() => client.assistant.suggest(request, { signal }),
		signal,
		(event) => {
			if (event.type === "activity") onActivity(event.text);
			else if (event.type === "suggestion") suggestion = event.suggestion;
		},
	);
	if (end.kind === "error") return { ok: false, message: end.message };
	if (end.kind === "broken" && end.message)
		return { ok: false, message: end.message };
	return suggestion
		? { ok: true, suggestion }
		: { ok: false, message: NO_SUGGESTION };
}
