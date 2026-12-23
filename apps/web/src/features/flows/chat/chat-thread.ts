import { moveKindOf, savingKindOf } from "@nightshift/client";
import {
	AGENT_ENTRIES,
	type AgentEntryId,
	type ChatEvent,
	type ChatRequest,
	type EntryMove,
	type EntrySaving,
	entryOpening,
	type Flow,
	type FlowProposal,
} from "@nightshift/flows";

type AssistantUsage = Extract<ChatEvent, { type: "usage" }>["usage"];

export type ProposalStatus = "open" | "applied" | "discarded";

export type ChatProposal = {
	proposal: FlowProposal;
	baseJson: string;
	status: ProposalStatus;
};

export type ChatMessage =
	| { id: string; role: "person"; text: string }
	| {
			id: string;
			role: "agent";
			text: string;
			proposal?: ChatProposal;
			usage?: AssistantUsage;
			error?: string;
			stopped?: boolean;
	  };

export type AgentMessage = Extract<ChatMessage, { role: "agent" }>;

export type ChatThread = {
	threadId?: string;
	runId?: string;
	entry?: AgentEntryId;
	saving?: EntrySaving;
	move?: EntryMove;
	messages: ChatMessage[];
};

export const EMPTY_THREAD: ChatThread = { messages: [] };

export function startedBy(
	entry: AgentEntryId,
	about: { runId?: string; saving?: EntrySaving; move?: EntryMove } = {},
): ChatThread {
	return {
		...(about.runId ? { runId: about.runId } : {}),
		entry,
		...(about.saving ? { saving: about.saving } : {}),
		...(about.move ? { move: about.move } : {}),
		messages: [],
	};
}

export function threadEntry(thread: ChatThread): AgentEntryId {
	return thread.entry ?? (thread.runId ? "run.improve" : "flow.build");
}

export function chatAgent(thread: ChatThread): "builder" | "improver" {
	const improves = AGENT_ENTRIES[threadEntry(thread)].agent === "improver";
	return improves || thread.runId !== undefined ? "improver" : "builder";
}

export function threadOpening(thread: ChatThread): string | null {
	return entryOpening(threadEntry(thread), {
		...(thread.saving ? { saving: thread.saving } : {}),
		...(thread.move ? { move: thread.move } : {}),
	});
}

export function chatRequest(
	thread: ChatThread,
	input: { projectId: string; flowName: string; flow: Flow; message?: string },
): ChatRequest {
	const { message, ...where } = input;
	return {
		...where,
		entry: threadEntry(thread),
		...(message !== undefined
			? { message }
			: {
					...(thread.saving ? { saving: thread.saving } : {}),
					...(thread.move ? { move: thread.move } : {}),
				}),
		...(thread.threadId ? { threadId: thread.threadId } : {}),
		...(thread.runId ? { runId: thread.runId } : {}),
	};
}

function withLastAgent(
	thread: ChatThread,
	change: (message: AgentMessage) => AgentMessage,
): ChatThread {
	const last = thread.messages.at(-1);
	if (last?.role !== "agent") return thread;
	return {
		...thread,
		messages: [...thread.messages.slice(0, -1), change(last)],
	};
}

export function startAnswer(
	thread: ChatThread,
	text: string,
	ids: { person: string; agent: string },
): ChatThread {
	return {
		...thread,
		messages: [
			...thread.messages,
			{ id: ids.person, role: "person", text },
			{ id: ids.agent, role: "agent", text: "" },
		],
	};
}

export function applyChatEvent(
	thread: ChatThread,
	event: ChatEvent,
	baseJson: string,
): ChatThread {
	switch (event.type) {
		case "thread":
			return { ...thread, threadId: event.threadId };
		case "text":
			return withLastAgent(thread, (message) => ({
				...message,
				text: message.text + event.delta,
			}));
		case "proposal":
			return withLastAgent(thread, (message) => ({
				...message,
				proposal: { proposal: event.proposal, baseJson, status: "open" },
			}));
		case "usage":
			return withLastAgent(thread, (message) => ({
				...message,
				usage: event.usage,
			}));
		case "error":
			return withLastAgent(thread, (message) => ({
				...message,
				error: event.message,
			}));
		default:
			return thread;
	}
}

export function endAnswer(
	thread: ChatThread,
	end: { stopped: true } | { error: string },
): ChatThread {
	return withLastAgent(thread, (message) =>
		"stopped" in end
			? { ...message, stopped: true }
			: { ...message, error: message.error ?? end.error },
	);
}

export function setProposalStatus(
	thread: ChatThread,
	id: string,
	status: ProposalStatus,
): ChatThread {
	return {
		...thread,
		messages: thread.messages.map((message) =>
			message.id === id && message.role === "agent" && message.proposal
				? { ...message, proposal: { ...message.proposal, status } }
				: message,
		),
	};
}

export function restorePoint(
	thread: ChatThread,
	id: string,
): { baseJson: string; applied: string[] } | undefined {
	const at = thread.messages.findIndex((message) => message.id === id);
	const message = thread.messages[at];
	if (message?.role !== "agent" || message.proposal?.status !== "applied")
		return undefined;
	const applied = thread.messages
		.slice(at)
		.filter(
			(later) => later.role === "agent" && later.proposal?.status === "applied",
		)
		.map((later) => later.id);
	return { baseJson: message.proposal.baseJson, applied };
}

export function appliedFrom(thread: ChatThread): Map<string, number> {
	const counts = new Map<string, number>();
	let applied = 0;
	for (let at = thread.messages.length - 1; at >= 0; at--) {
		const message = thread.messages[at];
		if (message?.role !== "agent" || message.proposal?.status !== "applied")
			continue;
		applied += 1;
		counts.set(message.id, applied);
	}
	return counts;
}

export function threadKey(projectId: string, flowName: string): string {
	return `nightshift:flow-chat:${projectId}/${flowName}`;
}

type KeyStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readThread(
	store: KeyStore | undefined,
	key: string,
): ChatThread {
	try {
		const raw = store?.getItem(key);
		if (!raw) return EMPTY_THREAD;
		const parsed: unknown = JSON.parse(raw);
		if (!isThread(parsed)) return EMPTY_THREAD;
		return parsed;
	} catch {
		return EMPTY_THREAD;
	}
}

export function writeThread(
	store: KeyStore | undefined,
	key: string,
	thread: ChatThread,
): void {
	try {
		if (
			thread.messages.length === 0 &&
			!thread.threadId &&
			!thread.runId &&
			!thread.entry
		)
			store?.removeItem(key);
		else store?.setItem(key, JSON.stringify(thread));
	} catch {}
}

function isSaving(value: unknown): value is EntrySaving {
	if (typeof value !== "object" || value === null) return false;
	const { kind, step } = value as Record<string, unknown>;
	return (
		typeof kind === "string" &&
		savingKindOf(kind) !== undefined &&
		(step === undefined || typeof step === "string")
	);
}

function isMove(value: unknown): value is EntryMove {
	if (typeof value !== "object" || value === null) return false;
	const { kind, step } = value as Record<string, unknown>;
	return (
		typeof kind === "string" &&
		moveKindOf(kind) !== undefined &&
		(step === undefined || typeof step === "string")
	);
}

function isThread(value: unknown): value is ChatThread {
	if (typeof value !== "object" || value === null) return false;
	const { threadId, runId, entry, saving, move, messages } = value as Record<
		string,
		unknown
	>;
	if (threadId !== undefined && typeof threadId !== "string") return false;
	if (runId !== undefined && typeof runId !== "string") return false;
	if (
		entry !== undefined &&
		!(typeof entry === "string" && Object.hasOwn(AGENT_ENTRIES, entry))
	)
		return false;
	if (saving !== undefined && !isSaving(saving)) return false;
	if (move !== undefined && !isMove(move)) return false;
	return (
		Array.isArray(messages) &&
		messages.every(
			(message) =>
				typeof message === "object" &&
				message !== null &&
				typeof message.id === "string" &&
				(message.role === "person" || message.role === "agent") &&
				typeof message.text === "string",
		)
	);
}
