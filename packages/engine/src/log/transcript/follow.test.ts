import { describe, expect, test } from "bun:test";
import type { BusItem } from "./bus";
import { followOwnStep, type OwnFeedPorts } from "./follow";
import type { TranscriptEntry } from "./step-events";

const STEP = { spaceId: "space", runId: "run", stepId: "step" };

const entry = (seq: number, stepId = STEP.stepId): TranscriptEntry => ({
	seq,
	stepId,
	sessionId: null,
	at: seq,
	event: { type: "text", messageId: `m-${seq}`, delta: `word ${seq}` },
});

const upTo = (last: number, first = 1) =>
	Array.from({ length: last - first + 1 }, (_, i) => entry(first + i));

function going(saved: TranscriptEntry[], archive: TranscriptEntry[] = []) {
	const listeners = new Set<(item: BusItem) => void>();
	let ended = false;
	const ports: OwnFeedPorts = {
		watch(_runId, listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		stepEnded: async () => ended,
		ownEntries: async () => saved,
		archived: async () => (archive.length > 0 ? archive : null),
	};
	const publish = (item: BusItem) => {
		for (const listener of listeners) listener(item);
	};
	return {
		ports,
		listeners,
		write(...entries: TranscriptEntry[]) {
			for (const each of entries) publish({ kind: "transcript", entry: each });
		},
		end() {
			ended = true;
			publish({ kind: "step-changed", stepId: STEP.stepId });
		},
	};
}

async function seqsOf(
	feed: AsyncGenerator<TranscriptEntry>,
	onEntry?: (seq: number) => void,
): Promise<number[]> {
	const seqs: number[] = [];
	for await (const each of feed) {
		seqs.push(each.seq);
		onEntry?.(each.seq);
	}
	return seqs;
}

describe("a follower of a going step", () => {
	test("gives the entries so far, then each new entry, once and in order, and ends with the step", async () => {
		const step = going(upTo(500));
		const stop = new AbortController();
		const seqs = await seqsOf(
			followOwnStep(step.ports, STEP, 0, stop.signal),
			(seq) => {
				if (seq === 500) step.write(entry(501), entry(502));
				if (seq === 502) {
					step.write(entry(503));
					step.end();
				}
			},
		);
		expect(seqs).toEqual(upTo(503).map((e) => e.seq));
		expect(step.listeners.size).toBe(0);
	});

	test("entries that arrive during the replay come after it, and one that the replay gave is not given again", async () => {
		const step = going(upTo(300));
		const stop = new AbortController();
		const seqs = await seqsOf(
			followOwnStep(step.ports, STEP, 0, stop.signal),
			(seq) => {
				if (seq === 1) step.write(entry(299), entry(300), entry(301));
				if (seq === 150) step.write(entry(302), entry(1, "other step"));
				if (seq === 300) step.write(entry(303));
				if (seq === 303) step.end();
			},
		);
		expect(seqs).toEqual(upTo(303).map((e) => e.seq));
	});

	test("starts after the entry that the reader has, and leaves the saved entries as they are", async () => {
		const saved = upTo(40);
		const step = going(saved);
		const stop = new AbortController();
		const seqs = await seqsOf(
			followOwnStep(step.ports, STEP, 25, stop.signal),
			(seq) => {
				if (seq === 40) step.end();
			},
		);
		expect(seqs).toEqual(upTo(40, 26).map((e) => e.seq));
		expect(saved).toEqual(upTo(40));
	});

	test("a reader that leaves during the replay gets no more entries", async () => {
		const step = going(upTo(100));
		const stop = new AbortController();
		const seqs = await seqsOf(
			followOwnStep(step.ports, STEP, 0, stop.signal),
			(seq) => {
				if (seq === 10) stop.abort();
			},
		);
		expect(seqs).toEqual(upTo(10).map((e) => e.seq));
		expect(step.listeners.size).toBe(0);
	});
});

describe("a follower of a step that ended", () => {
	test("gives the saved entries and ends", async () => {
		const step = going(upTo(20));
		step.end();
		const seqs = await seqsOf(
			followOwnStep(step.ports, STEP, 0, new AbortController().signal),
		);
		expect(seqs).toEqual(upTo(20).map((e) => e.seq));
	});

	test("reads the archive when no entry is saved any more", async () => {
		const step = going([], upTo(12));
		step.end();
		const seqs = await seqsOf(
			followOwnStep(step.ports, STEP, 4, new AbortController().signal),
		);
		expect(seqs).toEqual(upTo(12, 5).map((e) => e.seq));
	});
});
