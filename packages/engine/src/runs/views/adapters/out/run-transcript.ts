import { now as timeNow } from "@nightshift/time";
import {
	type DerivedStep,
	type RunBus,
	type RunLog,
	type TranscriptEntry,
	waker,
} from "../../../../log";
import { deriveSteps, type FeedStep } from "../../../../read";

export type StepEntries = (
	step: FeedStep,
	afterSeq: number,
	signal: AbortSignal,
) => AsyncIterable<TranscriptEntry>;

export type RunTranscriptPorts = {
	log: Pick<RunLog, "derive">;
	bus: RunBus;
	stepEntries: StepEntries;
	holdMs?: number;
	window?: number;
};

const DEFAULT_HOLD_MS = 5_000;
const DEFAULT_WINDOW = 4;

export async function* followRunTranscript(
	ports: RunTranscriptPorts,
	run: { id: string; spaceId: string },
	afterSeq: number,
	signal: AbortSignal,
): AsyncGenerator<TranscriptEntry> {
	const holdMs = ports.holdMs ?? DEFAULT_HOLD_MS;
	const window = ports.window ?? DEFAULT_WINDOW;
	const stop = new AbortController();
	const abort = () => stop.abort();
	signal.addEventListener("abort", abort, { once: true });
	if (signal.aborted) stop.abort();
	const wakeUp = waker(stop.signal);

	let last = afterSeq;
	const held = new Map<number, { entry: TranscriptEntry; came: number }>();
	const out: TranscriptEntry[] = [];
	const failures: unknown[] = [];
	const followed = new Set<string>();
	const queued: { step: DerivedStep; initial: boolean }[] = [];
	let reading = 0;
	let streams = 0;
	let replaying: number | null = null;
	let clockFrom = Number.POSITIVE_INFINITY;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let changed = true;
	let deriving = false;

	const emit = (entry: TranscriptEntry) => {
		last = entry.seq;
		out.push(entry);
	};

	function release(upTo: number) {
		const seqs = [...held.keys()]
			.filter((s) => s <= upTo)
			.sort((a, b) => a - b);
		for (const seq of seqs) {
			emit((held.get(seq) as { entry: TranscriptEntry }).entry);
			held.delete(seq);
		}
	}

	function flush() {
		for (let next = held.get(last + 1); next; next = held.get(last + 1)) {
			held.delete(last + 1);
			emit(next.entry);
		}
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
		if (held.size === 0) return;
		if (streams === 0 && queued.length === 0 && !changed && !deriving) {
			release(Number.POSITIVE_INFINITY);
			return;
		}
		if (clockFrom === Number.POSITIVE_INFINITY) return;
		const now = timeNow();
		let due = Number.POSITIVE_INFINITY;
		let upTo = Number.NEGATIVE_INFINITY;
		for (const [seq, { came }] of held) {
			const at = Math.max(came, clockFrom) + holdMs;
			if (at <= now) upTo = Math.max(upTo, seq);
			else due = Math.min(due, at);
		}
		if (upTo > Number.NEGATIVE_INFINITY) {
			release(upTo);
			flush();
			return;
		}
		timer = setTimeout(() => {
			timer = null;
			flush();
			wakeUp.notify();
		}, due - now);
	}

	function take(entry: TranscriptEntry) {
		if (entry.seq <= last || held.has(entry.seq)) return;
		held.set(entry.seq, { entry, came: timeNow() });
		flush();
		wakeUp.notify();
	}

	function replayed() {
		if (replaying === null || replaying > 0) return;
		replaying = 0;
		clockFrom = timeNow();
	}

	function follow(step: DerivedStep, ended: boolean, initial: boolean) {
		streams++;
		if (ended) reading++;
		const at = { spaceId: run.spaceId, runId: run.id, stepId: step.id };
		const from = last;
		void (async () => {
			try {
				for await (const entry of ports.stepEntries(at, from, stop.signal)) {
					take(entry);
				}
			} catch (error) {
				if (!stop.signal.aborted) failures.push(error);
			} finally {
				streams--;
				if (ended) reading--;
				if (initial && replaying !== null) {
					replaying--;
					replayed();
				}
				next();
				flush();
				wakeUp.notify();
			}
		})();
	}

	function next() {
		while (reading < window && queued.length > 0 && !stop.signal.aborted) {
			const { step, initial } = queued.shift() as (typeof queued)[number];
			follow(step, true, initial);
		}
	}

	async function derive() {
		deriving = true;
		try {
			const first = replaying === null;
			let initial = 0;
			const derived = await ports.log.derive([run.id], deriveSteps);
			const steps = (derived.get(run.id) ?? []).toSorted(
				(a, b) => a.openedSeq - b.openedSeq,
			);
			for (const step of steps) {
				const key = `${step.id}:${step.openedSeq}`;
				if (followed.has(key)) continue;
				followed.add(key);
				if (step.endedAt === null) {
					follow(step, false, false);
				} else {
					queued.push({ step, initial: first });
					if (first) initial++;
				}
			}
			if (first) replaying = initial;
			next();
		} finally {
			deriving = false;
		}
		replayed();
		flush();
	}

	const off = ports.bus.subscribe(run.id, (item) => {
		if (item.kind === "transcript") return;
		changed = true;
		wakeUp.notify();
	});
	try {
		while (!stop.signal.aborted) {
			if (failures.length > 0) throw failures[0];
			const entry = out.shift();
			if (entry) {
				yield entry;
				continue;
			}
			if (changed) {
				changed = false;
				await derive();
				continue;
			}
			await wakeUp.wait();
		}
	} finally {
		off();
		stop.abort();
		if (timer) clearTimeout(timer);
		wakeUp.close();
		signal.removeEventListener("abort", abort);
	}
}
