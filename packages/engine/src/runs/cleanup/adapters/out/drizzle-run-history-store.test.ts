import { describe, expect, test } from "bun:test";
import { flowCopy } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { historySeed } from "../../test-support";
import { drizzleRunHistoryStore } from "./drizzle-run-history-store";

async function setup() {
	const db = await migratedDb();
	return {
		flowCopies: async () =>
			(await db.select({ json: flowCopy.json }).from(flowCopy))
				.map((row) => row.json)
				.sort(),
		...(await historySeed(db)),
		runHistoryStore: drizzleRunHistoryStore(db),
	};
}

const DAY_MS = 24 * 60 * 60_000;

describe("RunHistoryStore over drizzle", () => {
	test("reads each run with its flow, its end and whether it holds a walker's last event", async () => {
		const ports = await setup();
		await ports.run({ id: "done", createdAt: DAY_MS, endedAt: 2 * DAY_MS });
		await ports.run({ id: "gate", createdAt: 3 * DAY_MS, status: "waiting" });
		await ports.run({
			id: "open",
			createdAt: 4 * DAY_MS,
			endedAt: null,
			flowName: null,
		});
		const runs = await ports.runHistoryStore.runs();
		expect(runs.sort((a, b) => a.createdAt - b.createdAt)).toEqual([
			{
				id: "done",
				flow: "project-1\nnightly",
				createdAt: DAY_MS,
				endedAt: 2 * DAY_MS,
				holdsWalkerTail: false,
			},
			{
				id: "gate",
				flow: "project-1\nnightly",
				createdAt: 3 * DAY_MS,
				endedAt: null,
				holdsWalkerTail: false,
			},
			{
				id: "open",
				flow: "project-1\n",
				createdAt: 4 * DAY_MS,
				endedAt: null,
				holdsWalkerTail: true,
			},
		]);
	});

	test("forgets a run with every row of it, and knows only the runs it keeps", async () => {
		const ports = await setup();
		await ports.run({ id: "old", createdAt: DAY_MS });
		await ports.run({ id: "kept", createdAt: 2 * DAY_MS });
		await ports.runHistoryStore.forget(["old"]);
		expect(await ports.rowsOf("old")).toBe(0);
		expect(await ports.rowsOf("kept")).toBe(10);
		expect(await ports.runHistoryStore.known(["old", "kept", "never"])).toEqual(
			new Set(["kept"]),
		);
	});

	test("keeps a flow copy while a run points to it, and forgets it with its last run", async () => {
		const ports = await setup();
		await ports.run({ id: "alone", createdAt: DAY_MS, flow: '{"of":"alone"}' });
		await ports.run({ id: "old", createdAt: DAY_MS, flow: '{"of":"both"}' });
		await ports.run({
			id: "kept",
			createdAt: 2 * DAY_MS,
			flow: '{"of":"both"}',
		});
		await ports.runHistoryStore.forget(["alone", "old"]);
		expect(await ports.flowCopies()).toEqual(['{"of":"both"}', "{}"]);
		await ports.runHistoryStore.forget(["kept"]);
		expect(await ports.flowCopies()).toEqual([]);
	});

	test("forgets many runs in parts, and lets other work go on between them", async () => {
		const ports = await setup();
		const ids = Array.from({ length: 30 }, (_, i) => `old-${i}`);
		for (const id of ids) await ports.run({ id, createdAt: DAY_MS });
		let turns = 0;
		const other = setInterval(() => turns++, 0);
		await ports.runHistoryStore.forget(ids);
		clearInterval(other);
		expect(turns).toBeGreaterThan(1);
		expect(await ports.runHistoryStore.known(ids)).toEqual(new Set());
	});
});
