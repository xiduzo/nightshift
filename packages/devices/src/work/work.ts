import { messageOf } from "@nightshift/refusal";
import { now as timeNow } from "@nightshift/time";
import {
	secretRequestSchema,
	UNREADABLE_REQUEST,
	type WorkReply,
	type WorkRequest,
	workRequestSchema,
} from "../contract";
import { backoff, type Link, pause } from "../links";

export const REPLY_DEADLINE_MS = 10 * 60_000;

export type WorkServer = {
	attach(link: Pick<Link, "stream" | "ready">): () => void;
	running(): number;
};

export type ServedCalls = {
	readonly running: Map<string, AbortController>;
	link: Pick<Link, "ready"> | null;
};

export function servedCalls(): ServedCalls {
	return { running: new Map(), link: null };
}

export function createWorkServer(deps: {
	serve(request: WorkRequest, signal: AbortSignal): AsyncIterable<WorkReply>;
	served?: ServedCalls;
	replyDeadlineMs?: () => number;
	now?: () => number;
	pause?: (ms: number) => Promise<void>;
}): WorkServer {
	const replyDeadlineMs = deps.replyDeadlineMs ?? (() => REPLY_DEADLINE_MS);
	const now = deps.now ?? timeNow;
	const wait = deps.pause ?? pause;
	const served = deps.served ?? servedCalls();
	const calls = served.running;
	const acks = new Map<string, () => void>();

	function outbox(id: string, abort: () => void) {
		const pending: WorkReply[] = [];
		let ended = false;
		let ackDue = false;
		let closed = false;
		let busy = false;
		let failingSince: number | null = null;
		const waits = backoff({ firstMs: 1_000, maxMs: 30_000 });
		async function pump() {
			if (busy || closed) return;
			busy = true;
			try {
				while (pending.length > 0 || ended || ackDue) {
					ackDue = false;
					const replies = pending.splice(0, 500);
					const done = ended && pending.length === 0;
					const since = failingSince ?? now();
					try {
						const link = served.link;
						if (!link) throw new Error("No link to the Host.");
						const client = await link.ready(
							AbortSignal.timeout(
								Math.max(0, since + replyDeadlineMs() - now()),
							),
						);
						const { known } = await client.devices.workReply({
							id,
							replies,
							done,
						});
						failingSince = null;
						waits.reset();
						if (!known) {
							closed = true;
							abort();
							return;
						}
						if (done) {
							closed = true;
							return;
						}
					} catch {
						pending.unshift(...replies);
						failingSince = since;
						if (now() - failingSince >= replyDeadlineMs()) {
							closed = true;
							abort();
							return;
						}
						await wait(waits.next());
					}
				}
			} finally {
				busy = false;
			}
		}
		return {
			ack() {
				ackDue = true;
				void pump();
			},
			push(reply: WorkReply) {
				pending.push(reply);
				void pump();
			},
			end() {
				ended = true;
				void pump();
			},
		};
	}

	async function serve(id: string, raw: unknown): Promise<void> {
		const controller = new AbortController();
		calls.set(id, controller);
		const out = outbox(id, () => controller.abort());
		out.ack();
		acks.set(id, () => out.ack());
		try {
			const run = workRequestSchema.safeParse(raw);
			const parsed = run.success ? run : secretRequestSchema.safeParse(raw);
			if (!parsed.success) {
				out.push({ kind: "error", message: UNREADABLE_REQUEST });
				return;
			}
			for await (const reply of deps.serve(
				parsed.data as unknown as WorkRequest,
				controller.signal,
			)) {
				out.push(reply);
			}
		} catch (error) {
			out.push({
				kind: "error",
				message: messageOf(error),
			});
		} finally {
			calls.delete(id);
			acks.delete(id);
			out.end();
		}
	}

	return {
		running: () => calls.size,
		attach(next) {
			served.link = next;
			const stop = next.stream("devices.work", async (client, signal) => {
				const stream = await client.devices.work(
					{ running: [...calls.keys()] },
					{ signal },
				);
				for await (const delivery of stream) {
					if (delivery.kind === "cancel") {
						calls.get(delivery.id)?.abort();
					} else if (!calls.has(delivery.id)) {
						void serve(delivery.id, delivery.request);
					} else {
						acks.get(delivery.id)?.();
					}
				}
			});
			return () => {
				stop();
				if (served.link === next) served.link = null;
			};
		},
	};
}
