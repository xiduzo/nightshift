import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { FeedStep, TranscriptEntry } from "@nightshift/engine";
import { createRunBus, type RunBus } from "@nightshift/engine/testing";
import { now } from "@nightshift/time";
import {
	createTranscriptFeeds,
	type FeedSend,
	type FollowPumps,
	type TranscriptFeeds,
} from "./feeds";

const SPACE = "space-1";
const RUN = "run-1";
const STEP: { spaceId: string; runId: string; stepId: string } = {
	spaceId: SPACE,
	runId: RUN,
	stepId: "step-1",
};

let wBus: RunBus;
let files: Map<string, TranscriptEntry[]>;
let endedOnW: Set<string>;
let endedOnH: Set<string>;
let archiveOnH: Map<string, TranscriptEntry[]>;
let pushes: { stepId: string; seqs: number[]; ended: boolean }[];
let seq: number;

let w: TranscriptFeeds;
let h: TranscriptFeeds;
let v: TranscriptFeeds;
let pumps: FollowPumps;
let stopDemand: () => void;
const controllers: AbortController[] = [];

const owner = async (runId: string) =>
	runId === RUN ? { walkerId: "w", spaceId: SPACE } : null;

beforeEach(() => {
	wBus = createRunBus();
	files = new Map();
	endedOnW = new Set();
	endedOnH = new Set();
	archiveOnH = new Map();
	pushes = [];
	seq = 0;
	w = walker();
	h = createTranscriptFeeds({
		watch: createRunBus().subscribe,
		selfId: async () => "h",
		runOwner: owner,
		hostOf: async () => null,
		stepEnded: async (s) => endedOnH.has(s.stepId),
		ownEntries: async () => [],
		archived: async (s) => archiveOnH.get(s.stepId) ?? null,
	});
	v = createTranscriptFeeds({
		watch: createRunBus().subscribe,
		selfId: async () => "v",
		runOwner: owner,
		hostOf: async () => "h",
		stepEnded: async () => false,
		ownEntries: async () => [],
		archived: async () => null,
		upstream: (step, afterSeq, signal) => h.follow(step, afterSeq, signal),
	});
	pumps = w.pumps(pushToHost);
	stopDemand = h.onWanted("w", () =>
		queueMicrotask(() => pumps.set(h.wanted("w"))),
	);
});

afterEach(() => {
	for (const c of controllers.splice(0)) c.abort();
	stopDemand();
	pumps.close();
});

function walker(gatherMs?: number): TranscriptFeeds {
	return createTranscriptFeeds({
		watch: wBus.subscribe,
		selfId: async () => "w",
		runOwner: owner,
		hostOf: async () => "h",
		stepEnded: async (s) => endedOnW.has(s.stepId),
		ownEntries: async (s) => [...(files.get(s.stepId) ?? [])],
		archived: async () => null,
		retryMs: 5,
		gatherMs,
	});
}

async function pushToHost(
	step: FeedStep,
	entries: TranscriptEntry[],
	ended: boolean,
) {
	pushes.push({
		stepId: step.stepId,
		seqs: entries.map((e) => e.seq),
		ended,
	});
	h.deliver("w", step, entries, ended);
}

function gatherFor(gatherMs: number, send: FeedSend = pushToHost) {
	pumps.close();
	w = walker(gatherMs);
	pumps = w.pumps(send);
}

function write(stepId = STEP.stepId): TranscriptEntry {
	seq += 1;
	const entry: TranscriptEntry = {
		seq,
		stepId,
		sessionId: null,
		at: now(),
		event: { type: "command-output", stream: "stdout", text: `line ${seq}\n` },
	} as TranscriptEntry;
	files.set(stepId, [...(files.get(stepId) ?? []), entry]);
	wBus.publish(RUN, { kind: "transcript", entry });
	return entry;
}

function end(stepId = STEP.stepId) {
	endedOnW.add(stepId);
	wBus.publish(RUN, { kind: "step-changed", stepId });
}

function follow(feeds: TranscriptFeeds, afterSeq = 0, step = STEP) {
	const controller = new AbortController();
	controllers.push(controller);
	const got: number[] = [];
	const state = { got, ended: false, error: null as unknown };
	const done = (async () => {
		try {
			for await (const entry of feeds.follow(
				step,
				afterSeq,
				controller.signal,
			)) {
				got.push(entry.seq);
			}
			state.ended = !controller.signal.aborted;
		} catch (error) {
			state.error = error;
		}
	})();
	return { ...state, state, stop: () => controller.abort(), done };
}

async function until(check: () => boolean, ms = 2_000) {
	const deadline = now() + ms;
	while (!check()) {
		if (now() > deadline) throw new Error("timed out");
		await Bun.sleep(2);
	}
}

const settle = () => Bun.sleep(20);

describe("a step's feed", () => {
	test("on its Walker: catch-up from the file, then live, then its end", async () => {
		write();
		write();
		const f = follow(w);
		await until(() => f.got.length === 2);
		write();
		await until(() => f.got.length === 3);
		end();
		await f.done;
		expect(f.got).toEqual([1, 2, 3]);
		expect(f.state.ended).toBe(true);
	});

	test("through the Host: catch-up then live, and the step's end closes it", async () => {
		write();
		write();
		const f = follow(v);
		await until(() => f.got.length === 2);
		write();
		await until(() => f.got.length === 3);
		write();
		end();
		await f.done;
		expect(f.got).toEqual([1, 2, 3, 4]);
		expect(f.state.ended).toBe(true);
		expect(pushes.at(-1)?.ended).toBe(true);
	});

	test("two followers share one pump on the Walker", async () => {
		write();
		const first = follow(v);
		const second = follow(h);
		await until(() => first.got.length === 1 && second.got.length === 1);
		write();
		await until(() => first.got.length === 2 && second.got.length === 2);
		expect(first.got).toEqual([1, 2]);
		expect(second.got).toEqual([1, 2]);
		expect(pushes.flatMap((p) => p.seqs)).toEqual([1, 2]);
		expect(h.wanted("w")).toEqual([{ ...STEP, afterSeq: 2 }]);
	});

	test("the last follower leaving stops the Walker's pushes", async () => {
		write();
		const first = follow(v);
		const second = follow(v);
		await until(() => first.got.length === 1 && second.got.length === 1);
		first.stop();
		await settle();
		write();
		await until(() => second.got.length === 2);
		second.stop();
		await settle();
		expect(h.wanted("w")).toEqual([]);
		const before = pushes.length;
		write();
		write();
		await settle();
		expect(pushes.length).toBe(before);
	});

	test("nobody follows: nothing crosses the link", async () => {
		write();
		write();
		end();
		await settle();
		expect(pushes).toEqual([]);
		expect(h.wanted("w")).toEqual([]);
	});

	test("a reconnect resumes from its cursor without duplicates or gaps", async () => {
		write();
		write();
		const first = follow(v);
		await until(() => first.got.length === 2);
		first.stop();
		await first.done;
		write();
		write();
		await settle();
		const sentWhileAway = pushes.flatMap((p) => p.seqs);
		expect(sentWhileAway).toEqual([1, 2]);
		const again = follow(v, first.got.at(-1));
		await until(() => again.got.length === 2);
		write();
		await until(() => again.got.length === 3);
		expect([...first.got, ...again.got]).toEqual([1, 2, 3, 4, 5]);
		expect(pushes.flatMap((p) => p.seqs)).toEqual([1, 2, 3, 4, 5]);
	});

	test("a resend is harmless: the Host keeps each seq once", async () => {
		write();
		const f = follow(h);
		await until(() => f.got.length === 1);
		h.deliver("w", STEP, files.get(STEP.stepId) ?? [], false);
		write();
		await until(() => f.got.length === 2);
		expect(f.got).toEqual([1, 2]);
	});

	test("an entry pushed by a Device that does not walk the run is dropped", async () => {
		write();
		const f = follow(h);
		await until(() => f.got.length === 1);
		h.deliver(
			"intruder",
			STEP,
			[{ ...(files.get("step-1")?.[0] as TranscriptEntry), seq: 99 }],
			true,
		);
		await settle();
		expect(f.got).toEqual([1]);
		expect(f.state.ended).toBe(false);
	});

	test("an ended step whose copy is in the archive is read there, without the Walker", async () => {
		const entries = [write(), write()];
		end();
		endedOnH.add(STEP.stepId);
		archiveOnH.set(STEP.stepId, entries);
		const f = follow(v, 1);
		await f.done;
		expect(f.got).toEqual([2]);
		expect(f.state.ended).toBe(true);
		expect(pushes).toEqual([]);
	});

	test("an ended step whose copy has not landed yet comes from the Walker", async () => {
		write();
		write();
		end();
		endedOnH.add(STEP.stepId);
		const f = follow(v);
		await f.done;
		expect(f.got).toEqual([1, 2]);
		expect(f.state.ended).toBe(true);
	});

	test("a Walker refuses to pump a run it does not walk", async () => {
		const other = createTranscriptFeeds({
			watch: createRunBus().subscribe,
			selfId: async () => "someone-else",
			runOwner: owner,
			hostOf: async () => "h",
			stepEnded: async () => false,
			ownEntries: async () => files.get(STEP.stepId) ?? [],
			archived: async () => null,
		});
		const sent: number[] = [];
		const theirs = other.pumps(async (_s, entries) => {
			sent.push(...entries.map((e) => e.seq));
		});
		write();
		theirs.set([{ ...STEP, afterSeq: 0 }]);
		await settle();
		theirs.close();
		expect(sent).toEqual([]);
	});

	test("a run this Replica does not have is refused", async () => {
		const f = follow(v, 0, { ...STEP, runId: "nope" });
		await f.done;
		expect(String(f.state.error)).toContain(
			"Night Shift cannot find this run.",
		);
	});
});

describe("the Walker's pushes to the Host", () => {
	const HOUR = 3_600_000;

	test("entries that come close together cross in one push, in order, with the step's end", async () => {
		gatherFor(HOUR);
		const f = follow(h);
		await until(() => h.wanted("w").length === 1);
		for (let i = 0; i < 5; i++) {
			write();
			await Bun.sleep(1);
		}
		end();
		await f.done;
		expect(f.got).toEqual([1, 2, 3, 4, 5]);
		expect(f.state.ended).toBe(true);
		expect(pushes).toEqual([
			{ stepId: STEP.stepId, seqs: [1, 2, 3, 4, 5], ended: true },
		]);
	});

	test("a full batch crosses at once, without the wait", async () => {
		gatherFor(HOUR);
		const f = follow(h);
		await until(() => h.wanted("w").length === 1);
		for (let i = 0; i < 600; i++) write();
		await until(() => f.got.length >= 500);
		expect(pushes[0]?.seqs).toEqual(
			Array.from({ length: 500 }, (_, i) => i + 1),
		);
		expect(pushes[0]?.ended).toBe(false);
	});

	test("a push that fails is sent again, and nothing is lost or doubled", async () => {
		let failures = 1;
		gatherFor(HOUR, async (step, entries, ended) => {
			if (failures > 0) {
				failures -= 1;
				throw new Error("the Host is away");
			}
			await pushToHost(step, entries, ended);
		});
		const f = follow(h);
		await until(() => h.wanted("w").length === 1);
		write();
		write();
		write();
		end();
		await f.done;
		expect(f.got).toEqual([1, 2, 3]);
		expect(f.state.ended).toBe(true);
		expect(pushes.flatMap((p) => p.seqs)).toEqual([1, 2, 3]);
	});

	test("a follower who leaves while entries wait gets them all when it comes back", async () => {
		gatherFor(HOUR);
		const first = follow(h);
		await until(() => h.wanted("w").length === 1);
		write();
		write();
		await settle();
		first.stop();
		await first.done;
		await until(() => h.wanted("w").length === 0);
		const again = follow(h);
		write();
		end();
		await again.done;
		expect(again.got).toEqual([1, 2, 3]);
		expect(again.state.ended).toBe(true);
	});
});

describe("a viewer's transcript of a step (entries)", () => {
	let endedOnV: Set<string>;
	let archiveOnV: Map<string, TranscriptEntry[]>;
	let asked: string[];
	let follows: number[];
	let failNext: number;
	let dropAfter: number | null;

	beforeEach(() => {
		endedOnV = new Set();
		archiveOnV = new Map();
		asked = [];
		follows = [];
		failNext = 0;
		dropAfter = null;
	});

	function viewer(upstream = true) {
		return createTranscriptFeeds({
			watch: createRunBus().subscribe,
			selfId: async () => "v",
			runOwner: owner,
			hostOf: async () => "h",
			stepEnded: async (s) => endedOnV.has(s.stepId),
			ownEntries: async () => [],
			archived: async (s) => {
				asked.push(s.stepId);
				return archiveOnV.get(s.stepId) ?? null;
			},
			...(upstream
				? {
						async *upstream(step, afterSeq, signal) {
							follows.push(afterSeq);
							if (failNext > 0) {
								failNext -= 1;
								throw new Error("The Host is away.");
							}
							let sent = 0;
							for await (const entry of h.follow(step, afterSeq, signal)) {
								if (sent === dropAfter) {
									dropAfter = null;
									throw new Error("The link dropped.");
								}
								sent += 1;
								yield entry;
							}
						},
					}
				: {}),
			retryMs: 5,
			graceMs: 20,
		});
	}

	function read(feeds: TranscriptFeeds, afterSeq = 0, step = STEP) {
		const controller = new AbortController();
		controllers.push(controller);
		const state = { got: [] as number[], ended: false, error: null as unknown };
		const done = (async () => {
			try {
				for await (const entry of feeds.entries(
					step,
					afterSeq,
					controller.signal,
				)) {
					state.got.push(entry.seq);
				}
				state.ended = !controller.signal.aborted;
			} catch (error) {
				state.error = error;
			}
		})();
		return { state, stop: () => controller.abort(), done };
	}

	test("an ended step comes from the archive whole, and nothing crosses the link", async () => {
		const written = [write(), write(), write()];
		end();
		endedOnV.add(STEP.stepId);
		archiveOnV.set(STEP.stepId, written);
		const r = read(viewer(), 1);
		await r.done;
		expect(r.state.got).toEqual([2, 3]);
		expect(r.state.ended).toBe(true);
		expect(follows).toEqual([]);
		expect(pushes).toEqual([]);
	});

	test("a running step goes from live to its end, and then it is whole", async () => {
		write();
		const r = read(viewer());
		await until(() => r.state.got.length === 1);
		write();
		await until(() => r.state.got.length === 2);
		write();
		end();
		await r.done;
		expect(r.state.got).toEqual([1, 2, 3]);
		expect(r.state.ended).toBe(true);
	});

	test("a feed that fails is tried again from its last entry, without duplicates or gaps", async () => {
		write();
		write();
		write();
		failNext = 2;
		dropAfter = 2;
		const r = read(viewer());
		await until(() => r.state.got.length === 3);
		write();
		end();
		await r.done;
		expect(r.state.got).toEqual([1, 2, 3, 4]);
		expect(follows).toEqual([0, 0, 0, 2]);
	});

	test("an ended step whose feed stays silent is read from the archive once its copy lands", async () => {
		const written = [write(), write()];
		stopDemand();
		pumps.close();
		end();
		endedOnV.add(STEP.stepId);
		const r = read(viewer());
		await settle();
		expect(r.state.got).toEqual([]);
		archiveOnV.set(STEP.stepId, written);
		await r.done;
		expect(r.state.got).toEqual([1, 2]);
		expect(r.state.ended).toBe(true);
		expect(asked.length).toBeGreaterThan(1);
	});

	test("an ended step without a copy and without a Host is tried again, not given up", async () => {
		write();
		end();
		endedOnV.add(STEP.stepId);
		const r = read(viewer(false));
		await settle();
		expect(r.state.error).toBeNull();
		expect(r.state.ended).toBe(false);
		archiveOnV.set(STEP.stepId, files.get(STEP.stepId) ?? []);
		await r.done;
		expect(r.state.got).toEqual([1]);
	});

	test("on its Walker: the own file, then live; a step moved here with no file comes from the archive", async () => {
		const moved = { ...STEP, stepId: "moved" };
		const fromBefore: TranscriptEntry = {
			...write(),
			stepId: "moved",
		};
		files.delete(STEP.stepId);
		endedOnW.add("moved");
		const walker = createTranscriptFeeds({
			watch: wBus.subscribe,
			selfId: async () => "w",
			runOwner: owner,
			hostOf: async () => "h",
			stepEnded: async (s) => endedOnW.has(s.stepId),
			ownEntries: async (s) => [...(files.get(s.stepId) ?? [])],
			archived: async (s) => (s.stepId === "moved" ? [fromBefore] : null),
		});
		const old = read(walker, 0, moved);
		await old.done;
		expect(old.state.got).toEqual([1]);

		write();
		const r = read(walker);
		await until(() => r.state.got.length === 1);
		write();
		end();
		await r.done;
		expect(r.state.got).toEqual([2, 3]);
		expect(pushes).toEqual([]);
	});

	test("a run this Replica does not have is refused", async () => {
		const r = read(viewer(), 0, { ...STEP, runId: "nope" });
		await r.done;
		expect(String(r.state.error)).toContain(
			"Night Shift cannot find this run.",
		);
		expect(r.state.got).toEqual([]);
	});
});

describe("a listener of the wanted steps that throws", () => {
	test("leaves a trace in the log, and the next listener still hears the change", async () => {
		const warned: { line: string; error: unknown }[] = [];
		const lone = createTranscriptFeeds({
			watch: createRunBus().subscribe,
			selfId: async () => "h",
			runOwner: owner,
			hostOf: async () => null,
			stepEnded: async () => false,
			ownEntries: async () => [],
			archived: async () => null,
			warn: (line, error) => warned.push({ line, error }),
		});
		const broken = new Error("listener broke");
		let heard = 0;
		const offBroken = lone.onWanted("w", () => {
			throw broken;
		});
		const offHeard = lone.onWanted("w", () => {
			heard += 1;
		});
		const reader = follow(lone);
		await until(() => heard === 1);
		offBroken();
		offHeard();
		reader.stop();
		expect(warned.map((w) => w.error)).toEqual([broken]);
	});
});
