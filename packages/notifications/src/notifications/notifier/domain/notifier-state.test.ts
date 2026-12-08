import { describe, expect, test } from "bun:test";
import {
	createBundles,
	createPruneClock,
	createSendLanes,
	createSerialQueue,
	PRUNE_EVERY_MS,
} from "./notifier-state";

describe("the state of the notifier", () => {
	test("the queue runs one job after the other, and a failed one does not stop the next", async () => {
		const errors: string[] = [];
		const done: string[] = [];
		const queue = createSerialQueue((what) => errors.push(what));
		void queue.enqueue("first", async () => {
			await Promise.resolve();
			done.push("first");
		});
		void queue.enqueue("broken", async () => {
			throw new Error("no");
		});
		await queue.enqueue("last", async () => {
			done.push("last");
		});
		await queue.idle();
		expect(done).toEqual(["first", "last"]);
		expect(errors).toEqual(["broken"]);
	});

	test("sends of one key go in order, sends of other keys go at once, and a failed one does not stop the next", async () => {
		const errors: string[] = [];
		const done: string[] = [];
		const lanes = createSendLanes((what) => errors.push(what));
		let answer = () => {};
		const answered = new Promise<void>((resolve) => {
			answer = resolve;
		});
		lanes.send("a", "a push", async () => {
			await answered;
			done.push("a push");
		});
		lanes.send("a", "a broken", async () => {
			throw new Error("no");
		});
		lanes.send("a", "a withdraw", async () => {
			done.push("a withdraw");
		});
		lanes.send("b", "b push", async () => {
			done.push("b push");
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(done).toEqual(["b push"]);
		answer();
		await lanes.idle();
		expect(done).toEqual(["b push", "a push", "a withdraw"]);
		expect(errors).toEqual(["a broken"]);
	});

	test("a job alone waits for every send before it, and every send after it waits for it", async () => {
		const done: string[] = [];
		const lanes = createSendLanes(() => {});
		let answer = () => {};
		const answered = new Promise<void>((resolve) => {
			answer = resolve;
		});
		lanes.send("a", "a", async () => {
			await answered;
			done.push("a");
		});
		lanes.alone("held", async () => {
			done.push("held");
		});
		lanes.send("b", "b", async () => {
			done.push("b");
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(done).toEqual([]);
		answer();
		await lanes.idle();
		expect(done).toEqual(["a", "held", "b"]);
	});

	test("a bundle is withdrawn when the last Gate it names closes", () => {
		const bundles = createBundles();
		bundles.add({
			targetId: "t",
			key: "waiting:1",
			gates: new Set(["a", "b"]),
		});
		expect(bundles.closed("a")).toEqual([]);
		expect(bundles.closed("b").map((b) => b.key)).toEqual(["waiting:1"]);
		expect(bundles.closed("b")).toEqual([]);
	});

	test("the log is pruned at most once an hour", () => {
		const pruning = createPruneClock();
		expect(pruning.due(0)).toBe(true);
		expect(pruning.due(PRUNE_EVERY_MS - 1)).toBe(false);
		expect(pruning.due(PRUNE_EVERY_MS)).toBe(true);
	});
});
