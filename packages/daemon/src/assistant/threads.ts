import type { ChatExchange } from "@nightshift/agents";
import type { AgentProfileSettings } from "@nightshift/flows";
import { now as timeNow } from "@nightshift/time";

export type ThreadAgent = Pick<
	AgentProfileSettings,
	"harness" | "model" | "effort"
>;

const KEPT_EXCHANGES = 20;
const KEPT_ANSWER_CHARS = 4000;

export type ChatThread = {
	id: string;
	projectId: string;
	flowName: string;
	agent: ThreadAgent;
	builtin: "builder" | "improver";
	sessionId: string | null;
	exchanges: ChatExchange[];
	runIds: Set<string>;
	busy: boolean;
	usedAt: number;
};

export function keepExchange(thread: ChatThread, exchange: ChatExchange): void {
	const answer =
		exchange.answer.length > KEPT_ANSWER_CHARS
			? `${exchange.answer.slice(0, KEPT_ANSWER_CHARS)}…`
			: exchange.answer;
	thread.exchanges.push({ message: exchange.message, answer });
	if (thread.exchanges.length > KEPT_EXCHANGES) {
		thread.exchanges.splice(0, thread.exchanges.length - KEPT_EXCHANGES);
	}
}

export type ThreadStore = {
	get(id: string): ChatThread | null;
	start(
		fields: Pick<ChatThread, "projectId" | "flowName" | "agent" | "builtin">,
	): ChatThread;
};

export type ThreadStoreOptions = {
	cap?: number;
	idleMs?: number;
	now?: () => number;
};

export function createThreadStore(
	options: ThreadStoreOptions = {},
): ThreadStore {
	const cap = options.cap ?? 100;
	const idleMs = options.idleMs ?? 6 * 60 * 60 * 1000;
	const now = options.now ?? timeNow;
	const threads = new Map<string, ChatThread>();

	const expire = () => {
		const at = now();
		for (const [id, thread] of threads) {
			if (!thread.busy && at - thread.usedAt > idleMs) threads.delete(id);
		}
	};

	return {
		get(id) {
			expire();
			const thread = threads.get(id) ?? null;
			if (thread) thread.usedAt = now();
			return thread;
		},
		start(fields) {
			expire();
			while (threads.size >= cap) {
				let oldest: ChatThread | null = null;
				for (const thread of threads.values()) {
					if (!oldest || thread.usedAt < oldest.usedAt) oldest = thread;
				}
				if (!oldest) break;
				threads.delete(oldest.id);
			}
			const thread: ChatThread = {
				...fields,
				id: crypto.randomUUID(),
				sessionId: null,
				exchanges: [],
				runIds: new Set(),
				busy: false,
				usedAt: now(),
			};
			threads.set(thread.id, thread);
			return thread;
		},
	};
}
