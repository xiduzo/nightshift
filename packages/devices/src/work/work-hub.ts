import { randomUUID } from "node:crypto";
import {
	OFFLINE_AFTER_MS,
	type WorkDelivery,
	type WorkRelay,
	type WorkReply,
} from "../contract";

export const ACK_MS = 15_000;

export type WorkHub = WorkRelay & {
	take(
		deviceId: string,
		signal: AbortSignal,
		running: readonly string[],
	): AsyncIterable<WorkDelivery>;
	reply(
		deviceId: string,
		input: { id: string; replies: WorkReply[]; done: boolean },
	): boolean;
	placed(
		deviceId: string,
		run: { spaceId: string; projectId: string; runId: string },
	): boolean;
};

const STEP_CALLS: ReadonlySet<string> = new Set([
	"session",
	"exec",
	"callTool",
	"request",
	"decide",
]);

type Stream = {
	end: AbortController;
	left: boolean;
};

type OpenCall = {
	deviceId: string;
	request: WorkDelivery & { kind: "call" };
	takenBy: Stream | null;
	answered: boolean;
	ackTimer: Timer | null;
	stopping: boolean;
	push(replies: WorkReply[], done: boolean): void;
};

type Inbox = {
	deliveries: WorkDelivery[];
	wake: Set<() => void>;
	streams: Set<Stream>;
	lost: Timer | null;
};

export function createWorkHub(
	options: {
		lostAfterMs?: number;
		ackMs?: number;
		onBack?: (deviceId: string) => void;
	} = {},
): WorkHub {
	const lostAfterMs = options.lostAfterMs ?? OFFLINE_AFTER_MS;
	const ackMs = options.ackMs ?? ACK_MS;
	const inboxes = new Map<string, Inbox>();
	const calls = new Map<string, OpenCall>();

	function inbox(deviceId: string): Inbox {
		let found = inboxes.get(deviceId);
		if (!found) {
			found = {
				deliveries: [],
				wake: new Set(),
				streams: new Set(),
				lost: null,
			};
			inboxes.set(deviceId, found);
		}
		return found;
	}

	function wakeAll(box: Inbox) {
		for (const wake of box.wake) wake();
	}

	function deliver(deviceId: string, delivery: WorkDelivery) {
		const box = inbox(deviceId);
		box.deliveries.push(delivery);
		wakeAll(box);
	}

	function stopAckTimer(call: OpenCall) {
		if (call.ackTimer) clearTimeout(call.ackTimer);
		call.ackTimer = null;
	}

	function redeliver(call: OpenCall) {
		stopAckTimer(call);
		call.takenBy = null;
		if (call.stopping) {
			calls.delete(call.request.id);
			call.push([], true);
			return;
		}
		const box = inbox(call.deviceId);
		box.deliveries.unshift(call.request);
		wakeAll(box);
	}

	function lose(deviceId: string) {
		const box = inbox(deviceId);
		box.lost = null;
		box.deliveries = [];
		for (const [id, call] of calls) {
			if (call.deviceId !== deviceId) continue;
			calls.delete(id);
			stopAckTimer(call);
			call.push(
				[
					{
						kind: "error",
						message: "The device of this step went offline.",
						offline: true,
					},
				],
				true,
			);
		}
	}

	function leave(deviceId: string, stream: Stream) {
		if (stream.left) return;
		stream.left = true;
		const box = inbox(deviceId);
		box.streams.delete(stream);
		if (box.streams.size === 0 && !box.lost) {
			box.lost = setTimeout(() => lose(deviceId), lostAfterMs);
			box.lost.unref?.();
		}
	}

	function reachable(deviceId: string): boolean {
		const box = inboxes.get(deviceId);
		return box !== undefined && (box.streams.size > 0 || box.lost !== null);
	}

	return {
		online: (deviceId) => (inboxes.get(deviceId)?.streams.size ?? 0) > 0,
		stops: true,

		async *call(deviceId, request, signal, stop) {
			if (!reachable(deviceId)) {
				yield {
					kind: "error",
					message: "The device of this step is offline.",
					offline: true,
				};
				return;
			}
			if (signal?.aborted) return;
			const id = randomUUID();
			const queue: WorkReply[] = [];
			let ended = false;
			let wake: (() => void) | null = null;
			const notify = () => {
				const resolve = wake;
				wake = null;
				resolve?.();
			};
			const delivery = { kind: "call", id, request } as const;
			const open: OpenCall = {
				deviceId,
				request: delivery,
				takenBy: null,
				answered: false,
				ackTimer: null,
				stopping: false,
				push(replies, done) {
					queue.push(...replies);
					if (done) ended = true;
					notify();
				},
			};
			calls.set(id, open);
			const cancel = () => {
				if (!calls.delete(id)) return;
				stopAckTimer(open);
				ended = true;
				const box = inbox(deviceId);
				const waiting = box.deliveries.indexOf(delivery);
				if (waiting >= 0) box.deliveries.splice(waiting, 1);
				else deliver(deviceId, { kind: "cancel", id });
				notify();
			};
			const halt = () => {
				if (!calls.has(id) || open.stopping) return;
				if (!open.takenBy) {
					cancel();
					return;
				}
				open.stopping = true;
				deliver(deviceId, { kind: "cancel", id });
			};
			signal?.addEventListener("abort", cancel, { once: true });
			stop?.addEventListener("abort", halt, { once: true });
			deliver(deviceId, delivery);
			if (stop?.aborted) halt();
			try {
				while (true) {
					const reply = queue.shift();
					if (reply) {
						yield reply;
						continue;
					}
					if (ended) return;
					await new Promise<void>((resolve) => {
						wake = resolve;
					});
				}
			} finally {
				signal?.removeEventListener("abort", cancel);
				stop?.removeEventListener("abort", halt);
				cancel();
			}
		},

		async *take(deviceId, signal, running) {
			const box = inbox(deviceId);
			const serving = new Set(running);
			const served: OpenCall[] = [];
			for (const [id, call] of calls) {
				if (call.deviceId !== deviceId || !call.takenBy) continue;
				if (serving.has(id)) {
					served.push(call);
					if (call.stopping) box.deliveries.push({ kind: "cancel", id });
					continue;
				}
				if (!call.answered) {
					redeliver(call);
					continue;
				}
				calls.delete(id);
				stopAckTimer(call);
				call.push(
					[
						{
							kind: "error",
							message: "The device of this step stopped before the step ended.",
							offline: true,
						},
					],
					true,
				);
			}
			for (const id of serving) {
				if (!calls.has(id)) box.deliveries.push({ kind: "cancel", id });
			}
			for (const older of box.streams) {
				older.end.abort();
				leave(deviceId, older);
			}
			const stream: Stream = {
				end: new AbortController(),
				left: false,
			};
			for (const call of served) call.takenBy = stream;
			const back = box.streams.size === 0 && !box.lost;
			box.streams.add(stream);
			if (box.lost) {
				clearTimeout(box.lost);
				box.lost = null;
			}
			if (back) options.onBack?.(deviceId);
			const ended = AbortSignal.any([signal, stream.end.signal]);
			let wake: (() => void) | null = null;
			const notify = () => {
				const resolve = wake;
				wake = null;
				resolve?.();
			};
			box.wake.add(notify);
			ended.addEventListener("abort", notify, { once: true });
			try {
				while (!ended.aborted) {
					const delivery = box.deliveries.shift();
					if (delivery) {
						const call =
							delivery.kind === "call" ? calls.get(delivery.id) : undefined;
						if (call) {
							call.takenBy = stream;
							if (!call.answered) {
								call.ackTimer = setTimeout(() => {
									call.ackTimer = null;
									if (call.answered || call.takenBy !== stream) return;
									console.warn(
										`[work] device ${deviceId} did not confirm a call: its connection is dead, ${call.stopping ? "the stopped call ends" : "the call goes again"}`,
									);
									stream.end.abort();
									leave(deviceId, stream);
									redeliver(call);
								}, ackMs);
								call.ackTimer.unref?.();
							}
						}
						yield delivery;
						continue;
					}
					await new Promise<void>((resolve) => {
						wake = resolve;
					});
				}
			} finally {
				box.wake.delete(notify);
				ended.removeEventListener("abort", notify);
				leave(deviceId, stream);
			}
		},

		placed(deviceId, run) {
			for (const call of calls.values()) {
				const { request } = call.request;
				if (
					call.deviceId === deviceId &&
					request.runId === run.runId &&
					request.projectId === run.projectId &&
					request.spaceId === run.spaceId &&
					STEP_CALLS.has(request.call.kind)
				) {
					return true;
				}
			}
			return false;
		},

		reply(deviceId, { id, replies, done }) {
			const call = calls.get(id);
			if (!call || call.deviceId !== deviceId) return false;
			call.answered = true;
			stopAckTimer(call);
			if (done) calls.delete(id);
			call.push(replies, done);
			return true;
		},
	};
}
