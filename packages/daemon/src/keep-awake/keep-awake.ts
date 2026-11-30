import type { Engine, RunHere } from "@nightshift/engine";
import { NIGHT_SHIFT } from "@nightshift/engine";
import { now as timeNow } from "@nightshift/time";
import type { SleepHold, SleepLock } from "./sleep-lock";

export type RunFacts = Pick<
	RunHere,
	"id" | "status" | "wakeAt" | "waitReason"
> & {
	walker: { thisDevice: boolean };
	device: { thisDevice: boolean };
};

export type RunSource = {
	subscribe(listener: (runIds: readonly string[]) => void): () => void;
	run(runId: string): Promise<RunFacts | null>;
	openRuns(): Promise<RunFacts[]>;
};

export function needsThisComputer(run: RunFacts): boolean {
	const here = run.walker.thisDevice || run.device.thisDevice;
	if (!here) return false;
	if (run.status === "running") return true;
	return (
		run.status === "sleeping" &&
		run.wakeAt !== null &&
		run.waitReason !== "device-offline"
	);
}

async function runFactsOf(
	engine: Pick<Engine, "runHere">,
	runId: string,
): Promise<RunFacts | null> {
	const here = await engine.runHere(runId).catch(() => null);
	if (!here) return null;
	return {
		id: here.id,
		status: here.status,
		wakeAt: here.wakeAt,
		waitReason: here.waitReason,
		walker: { thisDevice: here.walkedHere },
		device: { thisDevice: here.stepsHere },
	};
}

export function engineRunSource(
	engine: Pick<Engine, "onLandedFacts" | "runHere" | "space">,
	spaces: () => Promise<string[]>,
): RunSource {
	return {
		subscribe: (listener) =>
			engine.onLandedFacts((facts) => {
				const runIds = new Set(
					facts.filter((f) => f.changes !== "spend").map((f) => f.runId),
				);
				if (runIds.size > 0) listener([...runIds]);
			}),
		run: (runId) => runFactsOf(engine, runId),
		async openRuns() {
			const out: RunFacts[] = [];
			for (const spaceId of await spaces()) {
				const runs = await engine.space(spaceId, NIGHT_SHIFT).listRuns();
				for (const run of runs) {
					if (run.endedAt !== null) continue;
					const facts = await runFactsOf(engine, run.id);
					if (facts) out.push(facts);
				}
			}
			return out;
		},
	};
}

export type KeepAwakeOptions = {
	enabled(): boolean;
	runs: RunSource;
	lock: SleepLock | null;
	checkMs?: number;
	retryMs?: number;
	now?: () => number;
	onError?: (message: string, error: unknown) => void;
};

export type KeepAwake = {
	start(): Promise<void>;
	stop(): void;
	holding(): boolean;
	check(): void;
	idle(): Promise<void>;
};

export function createKeepAwake(options: KeepAwakeOptions): KeepAwake {
	const now = options.now ?? timeNow;
	const retryMs = options.retryMs ?? 60_000;
	const onError =
		options.onError ??
		((message: string, error: unknown) =>
			console.error(`[keep-awake] ${message}`, error));
	const active = new Set<string>();
	let hold: SleepHold | null = null;
	let brokeAt: number | null = null;
	let queue: Promise<void> = Promise.resolve();
	let unsubscribe: (() => void) | null = null;
	let follows = 0;
	let timer: ReturnType<typeof setInterval> | null = null;
	let stopped = false;

	function enqueue(job: () => Promise<void>): void {
		queue = queue
			.then(job)
			.catch((error) => onError("The runs were not read.", error));
	}

	function release(): void {
		const current = hold;
		hold = null;
		current?.release();
	}

	function follow(): void {
		const current = ++follows;
		const read = async (runIds: readonly string[]) => {
			for (const runId of runIds) {
				const run = await options.runs.run(runId);
				if (current !== follows) return;
				if (run && needsThisComputer(run)) active.add(runId);
				else active.delete(runId);
			}
			check();
		};
		unsubscribe = options.runs.subscribe((runIds) => {
			enqueue(() => read(runIds));
		});
		enqueue(async () => {
			const open = await options.runs.openRuns();
			if (current !== follows) return;
			for (const run of open) {
				if (needsThisComputer(run)) active.add(run.id);
			}
			check();
		});
	}

	function unfollow(): void {
		follows++;
		unsubscribe?.();
		unsubscribe = null;
		active.clear();
	}

	function check(): void {
		const on = !stopped && options.lock !== null && options.enabled();
		if (on && !unsubscribe) follow();
		if (!on && unsubscribe) unfollow();
		const wanted = on && active.size > 0;
		if (!wanted) {
			release();
			return;
		}
		if (hold || !options.lock) return;
		if (brokeAt !== null && now() - brokeAt < retryMs) return;
		const current = options.lock.acquire();
		hold = current;
		void current.ended.then(() => {
			if (hold !== current) return;
			hold = null;
			brokeAt = now();
			onError(
				"This computer could not be kept awake.",
				new Error("The sleep lock ended on its own."),
			);
		});
	}

	return {
		async start() {
			stopped = false;
			timer = setInterval(check, options.checkMs ?? 5_000);
			check();
			await queue;
		},
		stop() {
			stopped = true;
			unfollow();
			if (timer) clearInterval(timer);
			timer = null;
			release();
		},
		holding: () => hold !== null,
		check,
		idle: () => queue,
	};
}
