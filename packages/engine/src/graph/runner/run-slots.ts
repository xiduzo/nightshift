import { AsyncLocalStorage } from "node:async_hooks";
import { Refusal } from "@nightshift/refusal";
import { RunRefusal, STILL_RUNNING } from "../../run-status";
import type { Thread } from "./thread";
import {
	type Intent,
	RELEASED,
	type RunnerDeps,
	type Taken,
	type TakeOptions,
} from "./turn";

const RELEASE_WAIT_MS = 5_000;

export type Walk = {
	controller: AbortController;
	done: Promise<void>;
	thread: Thread | null;
	yielding: false | "park" | "hand-over";
};

export type Slot = Walk | "starting" | "handed";

export type TurnState = { freed: boolean };

export type RunnerState = {
	threads: Map<string, Thread>;
	slots: Map<string, Slot>;
	queues: Map<string, Promise<void>>;
	inFlight: Set<Promise<void>>;
	capQueue: Map<string, Map<string, () => void>>;
	turnOf: AsyncLocalStorage<ReadonlySet<string>>;
	released: boolean;
};

function capKey(intent: Intent): string {
	return intent.kind === "answer" ? `answer:${intent.stepId}` : intent.kind;
}

export function createRunnerState(): RunnerState {
	return {
		threads: new Map(),
		slots: new Map(),
		queues: new Map(),
		inFlight: new Set(),
		capQueue: new Map(),
		turnOf: new AsyncLocalStorage(),
		released: false,
	};
}

export type TurnQueue = ReturnType<typeof createTurnQueue>;

export function createTurnQueue(
	state: RunnerState,
	deps: {
		shared: RunnerDeps["shared"];
		take: (
			runId: string,
			intent: Intent,
			options: TakeOptions,
		) => Promise<Taken>;
	},
) {
	const { shared, take } = deps;
	const { bus } = shared;
	const { slots, queues, inFlight, capQueue, turnOf } = state;

	const outside = <T>(fn: () => T): T => turnOf.exit(fn);

	async function settleTurns(): Promise<void> {
		if (inFlight.size === 0) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		await Promise.race([
			Promise.allSettled([...inFlight]),
			new Promise<void>((resolve) => {
				timer = setTimeout(resolve, RELEASE_WAIT_MS);
				timer.unref?.();
			}),
		]);
		clearTimeout(timer);
	}

	function walkOf(runId: string): Walk | undefined {
		const slot = slots.get(runId);
		return slot === "starting" || slot === "handed" ? undefined : slot;
	}

	function refuseTurn(runId: string): void {
		if (state.released) throw new Refusal("unavailable", RELEASED);
		if (turnOf.getStore()?.has(runId)) {
			throw new Error(
				`A Turn of run ${runId} cannot wait for another Turn of the same run.`,
			);
		}
	}

	function inTurn<T>(
		runId: string,
		fn: (turn: TurnState) => Promise<T>,
	): Promise<T> {
		refuseTurn(runId);
		const within = new Set([...(turnOf.getStore() ?? []), runId]);
		const previous = queues.get(runId) ?? Promise.resolve();
		const current = previous.then(() => {
			if (state.released) throw new Refusal("unavailable", RELEASED);
			return turnOf.run(within, () => runTurn(runId, fn));
		});
		const tail = current.then(
			() => {},
			() => {},
		);
		queues.set(runId, tail);
		void tail.then(() => {
			if (queues.get(runId) === tail) queues.delete(runId);
		});
		return current;
	}

	async function runTurn<T>(
		runId: string,
		fn: (turn: TurnState) => Promise<T>,
	): Promise<T> {
		const turn: TurnState = { freed: false };
		const running = fn(turn);
		const settled = running.then(
			() => {},
			() => {},
		);
		inFlight.add(settled);
		try {
			return await running;
		} finally {
			inFlight.delete(settled);
			if (slots.get(runId) === "starting") {
				slots.delete(runId);
				turn.freed = true;
			}
			if (turn.freed) slotFreed(runId);
		}
	}

	function reserve(
		runId: string,
		intent: Intent,
		options: TakeOptions,
	): boolean {
		if (slots.get(runId) === "handed") {
			slots.set(runId, "starting");
			return true;
		}
		if (slots.has(runId)) throw new RunRefusal("not-now", STILL_RUNNING);
		const runCap = shared.settings().maxConcurrentRuns;
		if (slots.size >= runCap) {
			if (options.whenFull === "queue") {
				const queued = capQueue.get(runId) ?? new Map<string, () => void>();
				queued.set(
					capKey(intent),
					options.retry ??
						(() => {
							take(runId, intent, options).catch((error) => {
								console.error(`[engine] could not take run ${runId}`, error);
							});
						}),
				);
				capQueue.set(runId, queued);
				return false;
			}
			throw new Refusal(
				"conflict",
				`The run cap is reached: ${slots.size} of ${runCap} runs are running. Stop a run or wait for one to end.`,
			);
		}
		slots.set(runId, "starting");
		return true;
	}

	function slotFreed(runId: string): void {
		bus.publish(runId, { kind: "status-changed" });
		if (state.released) return;
		const retries = [...capQueue.values()].flatMap((queued) => [
			...queued.values(),
		]);
		capQueue.clear();
		for (const retry of retries) outside(retry);
	}

	return {
		outside,
		settleTurns,
		walkOf,
		refuseTurn,
		inTurn,
		reserve,
		slotFreed,
	};
}
