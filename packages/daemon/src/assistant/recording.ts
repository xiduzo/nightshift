import type { AnswerCost } from "@nightshift/engine";
import {
	AGENT_ENTRIES,
	type AgentEntryId,
	type AssistantScope,
	type AssistantService,
	type AssistantUsage,
	type ChatEvent,
	type ChatRequest,
	type ExplanationEvent,
	type SuggestionEvent,
} from "@nightshift/flows";
import { now as timeNow } from "@nightshift/time";

export type RecordingDeps = {
	keep: (cost: AnswerCost) => Promise<void>;
	projectOfRun: (
		runId: string,
		scope: AssistantScope,
	) => Promise<string | null>;
	now?: () => number;
	rememberedChats?: number;
};

type AnyEvent = SuggestionEvent | ChatEvent | ExplanationEvent;

type Answered = Pick<AnswerCost, "agent" | "entry" | "projectId">;

function spent(usage: AssistantUsage): boolean {
	return (
		usage.inputTokens > 0 || usage.outputTokens > 0 || (usage.costUsd ?? 0) > 0
	);
}

function entered(request: ChatRequest): "builder" | "improver" {
	const agent = request.entry
		? AGENT_ENTRIES[request.entry].agent
		: request.runId
			? "improver"
			: "builder";
	return agent === "improver" ? "improver" : "builder";
}

export function recordingAssistant(
	service: AssistantService,
	deps: RecordingDeps,
): AssistantService {
	const now = deps.now ?? timeNow;
	const cap = deps.rememberedChats ?? 1000;
	const improverChats = new Set<string>();
	const rememberImprover = (threadId: string) => {
		improverChats.delete(threadId);
		improverChats.add(threadId);
		for (const oldest of improverChats) {
			if (improverChats.size <= cap) break;
			improverChats.delete(oldest);
		}
	};

	async function* metered<Event extends AnyEvent>(
		stream: AsyncIterable<Event>,
		scope: AssistantScope,
		answered: () => Promise<Answered> | Answered,
		each?: (event: Event) => void,
	): AsyncGenerator<Event> {
		let usage: AssistantUsage | null = null;
		try {
			for await (const event of stream) {
				if (event.type === "usage") usage = event.usage;
				each?.(event);
				yield event;
			}
		} finally {
			if (usage && spent(usage)) {
				try {
					await deps.keep({
						...(await answered()),
						at: now(),
						spaceId: scope.spaceId,
						personId: scope.personId,
						inputTokens: usage.inputTokens,
						outputTokens: usage.outputTokens,
						costUsd: usage.costUsd ?? null,
					});
				} catch (error) {
					console.warn(
						"[assistant] could not keep the cost of an answer",
						error,
					);
				}
			}
		}
	}

	return {
		suggest: (request, signal, scope) =>
			metered(service.suggest(request, signal, scope), scope, () => ({
				agent: "field-writer",
				entry: "field.suggest",
				projectId: request.projectId,
			})),

		chat(request, signal, scope) {
			let agent = entered(request);
			return metered(
				service.chat(request, signal, scope),
				scope,
				() => {
					const entry: AgentEntryId | null =
						request.entry ?? (agent === "builder" ? "flow.build" : null);
					return { agent, entry, projectId: request.projectId };
				},
				(event) => {
					if (event.type !== "thread") return;
					const continued = event.threadId === request.threadId;
					if (continued && improverChats.has(event.threadId)) {
						agent = "improver";
					}
					if (agent === "improver") rememberImprover(event.threadId);
				},
			);
		},

		explain: (request, signal, scope) =>
			metered(service.explain(request, signal, scope), scope, async () => ({
				agent: "explainer",
				entry: "run.why",
				projectId: await deps
					.projectOfRun(request.runId, scope)
					.catch(() => null),
			})),

		agents: () => service.agents(),
		check: (id, signal) => service.check(id, signal),
	};
}
