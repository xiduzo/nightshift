import { AsyncLocalStorage } from "node:async_hooks";
import { Refusal } from "@nightshift/refusal";
import type { Held, Intent, Taken, TakeOptions } from "../../../../graph";
import type { RunRow, RunState } from "../../../../log";
import type { Turns } from "../../application/ports";

const RELEASED = "Night Shift is restarting. Try again in a moment.";

type HeldRun = { row: RunRow; runState: RunState; active: boolean };

export function inMemoryTurns() {
	const runs = new Map<string, HeldRun>();
	const queues = new Map<string, Promise<unknown>>();
	const within = new AsyncLocalStorage<ReadonlySet<string>>();
	const answers: Taken[] = [];
	let released = false;

	function refuseTurn(runId: string): void {
		if (released) throw new Refusal("unavailable", RELEASED);
		if (within.getStore()?.has(runId)) {
			throw new Error(
				`A Turn of run ${runId} cannot wait for another Turn of the same run.`,
			);
		}
	}

	async function inTurn<T>(runId: string, work: () => Promise<T>): Promise<T> {
		refuseTurn(runId);
		const inside = new Set([...(within.getStore() ?? []), runId]);
		const current = (queues.get(runId) ?? Promise.resolve()).then(() => {
			if (released) throw new Refusal("unavailable", RELEASED);
			return within.run(inside, work);
		});
		queues.set(
			runId,
			current.then(
				() => {},
				() => {},
			),
		);
		return current;
	}

	function runOf(runId: string): HeldRun {
		const run = runs.get(runId);
		if (!run) throw new Error(`The twin has no run ${runId}.`);
		return run;
	}

	const twin = {
		taken: [] as { runId: string; intent: Intent }[],
		forgotten: [] as string[],
		restored: [] as { runId: string; state: RunState }[],
		continuedAfter: new Map<string, number>(),
		set(runId: string, run: HeldRun) {
			runs.set(runId, run);
		},
		answer(...taken: Taken[]) {
			answers.push(...taken);
		},
		release() {
			released = true;
		},

		take(runId: string, intent: Intent, options: TakeOptions = {}) {
			return inTurn(runId, async (): Promise<Taken> => {
				if (intent.kind !== "start") options.check?.(runOf(runId).runState);
				twin.taken.push({ runId, intent });
				return answers.shift() ?? { kind: "unchanged" };
			});
		},
		hold<T>(
			runId: string,
			work: (held: Held) => Promise<T>,
			_options?: { arrival?: boolean },
		) {
			return inTurn(runId, () => work({ ...runOf(runId) }));
		},
		forget(runId: string) {
			twin.forgotten.push(runId);
		},
		isActive(runId: string) {
			return runs.get(runId)?.active ?? false;
		},
		restore(runId: string, state: RunState) {
			twin.restored.push({ runId, state });
		},
		continueTranscriptAfter(runId: string, seq: number) {
			twin.continuedAfter.set(runId, seq);
		},
	};
	return twin satisfies Turns;
}

export type InMemoryTurns = ReturnType<typeof inMemoryTurns>;
