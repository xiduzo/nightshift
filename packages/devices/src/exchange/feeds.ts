import {
	type FeedStep,
	followOwnStep,
	HostUnreachableError,
	type PeerContext,
	RUN_NOT_FOUND,
	type TranscriptEntry,
} from "@nightshift/engine";
import { Refusal } from "@nightshift/refusal";
import type { FollowWant } from "../contract";
import { pause } from "../links";

export type FeedPorts = {
	watch: PeerContext["history"]["watch"];
	selfId(): Promise<string>;
	runOwner(
		runId: string,
	): Promise<{ walkerId: string; spaceId: string } | null>;
	hostOf(spaceId: string): Promise<string | null>;
	stepEnded(step: FeedStep): Promise<boolean>;
	ownEntries(step: FeedStep): Promise<TranscriptEntry[]>;
	archived(step: FeedStep): Promise<TranscriptEntry[] | null>;
	upstream?(
		step: FeedStep,
		afterSeq: number,
		signal: AbortSignal,
	): AsyncIterable<TranscriptEntry>;
	idleMs?: number;
	retryMs?: number;
	graceMs?: number;
	gatherMs?: number;
	warn?: (line: string, error: unknown) => void;
};

export type FollowPumps = {
	set(wants: readonly FollowWant[]): void;
	close(): void;
};

export type FeedSend = (
	step: FeedStep,
	entries: TranscriptEntry[],
	ended: boolean,
	signal: AbortSignal,
) => Promise<void>;

export type TranscriptFeeds = {
	entries(
		step: FeedStep,
		afterSeq: number,
		signal: AbortSignal,
	): AsyncIterable<TranscriptEntry>;
	follow(
		step: FeedStep,
		afterSeq: number,
		signal: AbortSignal,
	): AsyncIterable<TranscriptEntry>;
	wanted(walkerId: string): FollowWant[];
	onWanted(walkerId: string, listener: () => void): () => void;
	deliver(
		walkerId: string,
		step: FeedStep,
		entries: readonly TranscriptEntry[],
		ended: boolean,
	): void;
	pumps(send: FeedSend): FollowPumps;
};

type Tail = {
	walkerId: string;
	step: FeedStep;
	entries: TranscriptEntry[];
	last: number;
	ended: boolean;
	followers: number;
	wake: Set<() => void>;
	idle: ReturnType<typeof setTimeout> | null;
};

const DEFAULT_IDLE_MS = 5 * 60_000;
const DEFAULT_GRACE_MS = 5_000;
const DEFAULT_GATHER_MS = 50;
const BATCH = 500;

export function createTranscriptFeeds(ports: FeedPorts): TranscriptFeeds {
	const idleMs = ports.idleMs ?? DEFAULT_IDLE_MS;
	const retryMs = ports.retryMs ?? 2_000;
	const graceMs = ports.graceMs ?? DEFAULT_GRACE_MS;
	const gatherMs = ports.gatherMs ?? DEFAULT_GATHER_MS;
	const tails = new Map<string, Tail>();
	const listeners = new Map<string, Set<() => void>>();
	const warn =
		ports.warn ??
		((line: string, error: unknown) => console.error(line, error));

	function changed(walkerId: string) {
		for (const listener of [...(listeners.get(walkerId) ?? [])]) {
			try {
				listener();
			} catch (error) {
				warn(
					`[devices] a listener of the steps ${walkerId} sends failed`,
					error,
				);
			}
		}
	}

	const own = (step: FeedStep, afterSeq: number, signal: AbortSignal) =>
		followOwnStep(ports, step, afterSeq, signal);

	function openTail(step: FeedStep, walkerId: string): Tail {
		let tail = tails.get(step.stepId);
		if (
			tail &&
			(tail.walkerId !== walkerId || tail.step.runId !== step.runId)
		) {
			if (tail.idle) clearTimeout(tail.idle);
			tails.delete(step.stepId);
			tail = undefined;
		}
		if (!tail) {
			tail = {
				walkerId,
				step: { spaceId: step.spaceId, runId: step.runId, stepId: step.stepId },
				entries: [],
				last: 0,
				ended: false,
				followers: 0,
				wake: new Set(),
				idle: null,
			};
			tails.set(step.stepId, tail);
		}
		if (tail.idle) {
			clearTimeout(tail.idle);
			tail.idle = null;
		}
		tail.followers++;
		if (tail.followers === 1 && !tail.ended) changed(walkerId);
		return tail;
	}

	function closeTail(tail: Tail) {
		tail.followers--;
		if (tail.followers > 0) return;
		if (tail.ended) {
			if (tails.get(tail.step.stepId) === tail) tails.delete(tail.step.stepId);
			return;
		}
		changed(tail.walkerId);
		tail.idle = setTimeout(() => {
			if (tails.get(tail.step.stepId) === tail && tail.followers === 0) {
				tails.delete(tail.step.stepId);
			}
		}, idleMs);
		tail.idle.unref?.();
	}

	async function* relayed(
		step: FeedStep,
		walkerId: string,
		afterSeq: number,
		signal: AbortSignal,
	): AsyncGenerator<TranscriptEntry> {
		if (!tails.has(step.stepId) && (await ports.stepEnded(step))) {
			const archived = await ports.archived(step);
			if (archived) {
				for (const entry of archived) if (entry.seq > afterSeq) yield entry;
				return;
			}
		}
		const tail = openTail(step, walkerId);
		const wakeUp = waker(signal);
		tail.wake.add(wakeUp.notify);
		try {
			let at = afterSeq;
			let index = 0;
			while (!signal.aborted) {
				if (index < tail.entries.length) {
					const entry = tail.entries[index++] as TranscriptEntry;
					if (entry.seq <= at) continue;
					at = entry.seq;
					yield entry;
					continue;
				}
				if (tail.ended) return;
				await wakeUp.wait();
			}
		} finally {
			tail.wake.delete(wakeUp.notify);
			wakeUp.close();
			closeTail(tail);
		}
	}

	async function* follow(
		step: FeedStep,
		afterSeq: number,
		signal: AbortSignal,
	): AsyncGenerator<TranscriptEntry> {
		const owner = await ports.runOwner(step.runId);
		if (!owner || owner.spaceId !== step.spaceId) {
			throw new Refusal("not-found", RUN_NOT_FOUND);
		}
		if (owner.walkerId === (await ports.selfId())) {
			yield* own(step, afterSeq, signal);
			return;
		}
		if ((await ports.hostOf(step.spaceId)) === null) {
			yield* relayed(step, owner.walkerId, afterSeq, signal);
			return;
		}
		if (!ports.upstream) {
			throw new HostUnreachableError();
		}
		let at = afterSeq;
		for await (const entry of ports.upstream(step, afterSeq, signal)) {
			if (entry.stepId !== step.stepId || entry.seq <= at) continue;
			at = entry.seq;
			yield entry;
		}
	}

	async function* entries(
		step: FeedStep,
		afterSeq: number,
		signal: AbortSignal,
	): AsyncGenerator<TranscriptEntry> {
		const owner = await ports.runOwner(step.runId);
		if (!owner || owner.spaceId !== step.spaceId) {
			throw new Refusal("not-found", RUN_NOT_FOUND);
		}
		if (owner.walkerId === (await ports.selfId())) {
			yield* own(step, afterSeq, signal);
			return;
		}
		let at = afterSeq;
		while (!signal.aborted) {
			const ended = await ports.stepEnded(step);
			if (ended) {
				const copy = await ports.archived(step).catch(() => null);
				if (copy) {
					for (const entry of copy) {
						if (signal.aborted) return;
						if (entry.seq <= at) continue;
						at = entry.seq;
						yield entry;
					}
					return;
				}
			}
			const feed = new AbortController();
			const stop = () => feed.abort();
			signal.addEventListener("abort", stop, { once: true });
			let grace: ReturnType<typeof setTimeout> | null = null;
			const silent = () => {
				if (grace) clearTimeout(grace);
				grace = setTimeout(stop, graceMs);
			};
			if (ended) silent();
			const off = ports.watch(step.runId, (item) => {
				if (grace || item.kind === "transcript") return;
				void ports
					.stepEnded(step)
					.then((now) => {
						if (now && !grace) silent();
					})
					.catch(() => {});
			});
			let whole = false;
			try {
				for await (const entry of follow(step, at, feed.signal)) {
					if (entry.seq <= at) continue;
					at = entry.seq;
					if (grace) silent();
					yield entry;
				}
				whole = !feed.signal.aborted;
			} catch {
			} finally {
				off();
				if (grace) clearTimeout(grace);
				signal.removeEventListener("abort", stop);
			}
			if (whole) return;
			await pause(retryMs, signal);
		}
	}

	function pumps(send: FeedSend): FollowPumps {
		const running = new Map<string, AbortController>();
		const finished = new Set<string>();

		async function pump(want: FollowWant, signal: AbortSignal) {
			const step: FeedStep = {
				spaceId: want.spaceId,
				runId: want.runId,
				stepId: want.stepId,
			};
			const owner = await ports.runOwner(step.runId);
			if (
				!owner ||
				owner.spaceId !== step.spaceId ||
				owner.walkerId !== (await ports.selfId())
			) {
				return false;
			}
			const buffer: TranscriptEntry[] = [];
			let done = false;
			let failed = false;
			const wakeUp = waker(signal);
			const reader = (async () => {
				try {
					for await (const entry of own(step, want.afterSeq, signal)) {
						buffer.push(entry);
						if (buffer.length === 1 || buffer.length >= BATCH) {
							wakeUp.notify();
						}
					}
					done = !signal.aborted;
				} catch {
					failed = true;
				} finally {
					wakeUp.notify();
				}
			})();
			try {
				while (!signal.aborted && !failed) {
					if (buffer.length === 0 && !done) {
						await wakeUp.wait();
						continue;
					}
					if (buffer.length < BATCH && !done && !failed) {
						await wakeUp.gather(gatherMs);
					}
					const batch = buffer.splice(0, BATCH);
					const ended = done && buffer.length === 0;
					if (!(await sendUntilTaken(step, batch, ended, signal))) break;
					if (ended) return true;
				}
				return false;
			} finally {
				wakeUp.close();
				await reader;
			}
		}

		async function sendUntilTaken(
			step: FeedStep,
			batch: TranscriptEntry[],
			ended: boolean,
			signal: AbortSignal,
		): Promise<boolean> {
			while (!signal.aborted) {
				try {
					await send(step, batch, ended, signal);
					return true;
				} catch {
					await pause(retryMs, signal);
				}
			}
			return false;
		}

		return {
			set(wants) {
				const ids = new Set(wants.map((w) => w.stepId));
				for (const [stepId, controller] of running) {
					if (ids.has(stepId)) continue;
					controller.abort();
					running.delete(stepId);
				}
				for (const stepId of finished) {
					if (!ids.has(stepId)) finished.delete(stepId);
				}
				for (const want of wants) {
					if (running.has(want.stepId) || finished.has(want.stepId)) continue;
					const controller = new AbortController();
					running.set(want.stepId, controller);
					void pump(want, controller.signal)
						.catch(() => false)
						.then((ended) => {
							if (running.get(want.stepId) !== controller) return;
							running.delete(want.stepId);
							if (ended) finished.add(want.stepId);
						});
				}
			},
			close() {
				for (const controller of running.values()) controller.abort();
				running.clear();
				finished.clear();
			},
		};
	}

	return {
		entries,
		follow,
		wanted(walkerId) {
			const wants: FollowWant[] = [];
			for (const tail of tails.values()) {
				if (tail.walkerId !== walkerId || tail.followers === 0 || tail.ended) {
					continue;
				}
				wants.push({ ...tail.step, afterSeq: tail.last });
			}
			return wants;
		},
		onWanted(walkerId, listener) {
			let set = listeners.get(walkerId);
			if (!set) {
				set = new Set();
				listeners.set(walkerId, set);
			}
			set.add(listener);
			return () => {
				const current = listeners.get(walkerId);
				current?.delete(listener);
				if (current?.size === 0) listeners.delete(walkerId);
			};
		},
		deliver(walkerId, step, entries, ended) {
			const tail = tails.get(step.stepId);
			if (
				!tail ||
				tail.walkerId !== walkerId ||
				tail.step.runId !== step.runId ||
				tail.step.spaceId !== step.spaceId ||
				tail.ended
			) {
				return;
			}
			for (const entry of entries) {
				if (entry.stepId !== step.stepId || entry.seq <= tail.last) continue;
				tail.entries.push(entry);
				tail.last = entry.seq;
			}
			if (ended) {
				tail.ended = true;
				if (tail.followers === 0) {
					if (tail.idle) clearTimeout(tail.idle);
					tails.delete(step.stepId);
				} else {
					changed(walkerId);
				}
			}
			for (const wake of [...tail.wake]) wake();
		},
		pumps,
	};
}

function waker(signal: AbortSignal) {
	let pending = false;
	let resolve: (() => void) | null = null;
	const notify = () => {
		pending = true;
		const wake = resolve;
		resolve = null;
		wake?.();
	};
	signal.addEventListener("abort", notify, { once: true });
	return {
		notify,
		wait(): Promise<void> {
			if (pending || signal.aborted) {
				pending = false;
				return Promise.resolve();
			}
			return new Promise<void>((r) => {
				resolve = () => {
					pending = false;
					r();
				};
			});
		},
		gather(ms: number): Promise<void> {
			pending = false;
			if (signal.aborted) return Promise.resolve();
			return new Promise<void>((r) => {
				const timer = setTimeout(() => {
					resolve = null;
					r();
				}, ms);
				resolve = () => {
					clearTimeout(timer);
					pending = false;
					r();
				};
			});
		},
		close() {
			signal.removeEventListener("abort", notify);
		},
	};
}
