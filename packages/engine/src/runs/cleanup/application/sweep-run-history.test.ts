import { describe, expect, test } from "bun:test";
import { historyPorts } from "../test-support";
import { sweepRunHistory } from "./sweep-run-history";

const DAY_MS = 24 * 60 * 60_000;
const NOW = 2_000 * DAY_MS;
const ROWS = 10;
const MIB = 1024 * 1024;
const daysAgo = (days: number) => NOW - days * DAY_MS;

async function setup(keep = 2) {
	const ports = await historyPorts();
	ports.ground.at = NOW;
	ports.ground.runsToKeepPerFlow = keep;
	return { ports, sweep: sweepRunHistory(ports) };
}

describe("sweepRunHistory", () => {
	test("removes an old run beyond the newest of its flow, with its rows and files", async () => {
		const { ports, sweep } = await setup();
		await ports.run({ id: "run-old", createdAt: daysAgo(400) });
		await ports.run({ id: "run-2", createdAt: daysAgo(300) });
		await ports.run({ id: "run-3", createdAt: daysAgo(200) });
		await ports.walkerMovedOn();
		ports.runHistoryFiles.add("run-old", daysAgo(400));
		ports.runHistoryFiles.add("run-3", daysAgo(200));

		expect(await sweep()).toEqual({
			forgot: ["run-old"],
			files: ["run-old"],
			artifacts: { runs: 0, bytes: 0 },
			compacted: false,
		});
		expect(await ports.rowsOf("run-old")).toBe(0);
		expect(ports.runHistoryFiles.removed).toEqual(["run-old"]);
		expect(await ports.rowsOf("run-3")).toBe(ROWS);
	});

	test("keeps an old run among the newest of its flow", async () => {
		const { ports, sweep } = await setup();
		await ports.run({ id: "nightly-old", createdAt: daysAgo(500) });
		await ports.run({
			id: "weekly-old",
			createdAt: daysAgo(400),
			flowName: "weekly",
		});
		await ports.run({ id: "nightly-new", createdAt: daysAgo(300) });
		await ports.walkerMovedOn();

		expect(await sweep()).toEqual({
			forgot: [],
			files: [],
			artifacts: { runs: 0, bytes: 0 },
			compacted: false,
		});
		expect(await ports.rowsOf("nightly-old")).toBe(ROWS);
		expect(await ports.rowsOf("weekly-old")).toBe(ROWS);
	});

	test("keeps a run younger than the window", async () => {
		const { ports, sweep } = await setup(1);
		await ports.run({ id: "young", createdAt: daysAgo(100) });
		await ports.run({ id: "newest", createdAt: daysAgo(1) });
		await ports.walkerMovedOn();

		expect((await sweep()).forgot).toEqual([]);
		expect(await ports.rowsOf("young")).toBe(ROWS);
	});

	test("keeps an old run that is not finished: at work, waiting, or with an open Gate", async () => {
		const { ports, sweep } = await setup(1);
		await ports.run({ id: "working", createdAt: daysAgo(500), endedAt: null });
		await ports.run({
			id: "sleeping",
			createdAt: daysAgo(450),
			status: "sleeping",
		});
		await ports.run({ id: "gate", createdAt: daysAgo(400), status: "waiting" });
		await ports.run({
			id: "failed",
			createdAt: daysAgo(350),
			status: "failed",
		});
		await ports.run({ id: "newest", createdAt: daysAgo(1) });
		await ports.walkerMovedOn();

		expect((await sweep()).forgot).toEqual(["failed"]);
		expect(await ports.rowsOf("working")).toBe(ROWS - 1);
		expect(await ports.rowsOf("sleeping")).toBe(ROWS);
		expect(await ports.rowsOf("gate")).toBe(ROWS);
	});

	test("keeps a run whose events have not reached the Host yet", async () => {
		const { ports, sweep } = await setup(1);
		await ports.run({ id: "unsent", createdAt: daysAgo(500) });
		await ports.run({ id: "newest", createdAt: daysAgo(1) });
		await ports.walkerMovedOn();
		ports.unsentRuns.held.add("unsent");

		expect((await sweep()).forgot).toEqual([]);
		expect(await ports.rowsOf("unsent")).toBe(ROWS);
	});

	test("keeps a run that holds the last event of a walker, so its count goes on", async () => {
		const { ports, sweep } = await setup(1);
		await ports.run({ id: "newest", createdAt: daysAgo(1) });
		await ports.run({
			id: "tail",
			createdAt: daysAgo(500),
			walkerId: "laptop",
		});

		expect((await sweep()).forgot).toEqual([]);
		expect(await ports.rowsOf("tail")).toBe(ROWS);
	});

	test("removes the files of a run that is gone, once they rest a day", async () => {
		const { ports, sweep } = await setup();
		ports.runHistoryFiles.add("gone-long-ago", daysAgo(30));
		ports.runHistoryFiles.add("gone-just-now", NOW - 60_000);

		expect(await sweep()).toEqual({
			forgot: [],
			files: ["gone-long-ago"],
			artifacts: { runs: 0, bytes: 0 },
			compacted: false,
		});
		expect(ports.runHistoryFiles.removed).toEqual(["gone-long-ago"]);
	});

	test("counts the artifacts that go with the runs it removes", async () => {
		const { ports, sweep } = await setup(1);
		await ports.run({ id: "old-with-art", createdAt: daysAgo(400) });
		await ports.run({ id: "old-plain", createdAt: daysAgo(350) });
		await ports.run({ id: "newest", createdAt: daysAgo(1) });
		await ports.walkerMovedOn();
		ports.runHistoryFiles.add("old-with-art", daysAgo(400), 3 * MIB);
		ports.runHistoryFiles.add("old-plain", daysAgo(350));
		ports.runHistoryFiles.add("newest", daysAgo(1), MIB);

		const swept = await sweep();

		expect(swept.artifacts).toEqual({ runs: 1, bytes: 3 * MIB });
		expect(ports.runHistoryFiles.removed.sort()).toEqual([
			"old-plain",
			"old-with-art",
		]);
	});

	test("measures the window from the longest range a view offers", async () => {
		const { ports, sweep } = await setup(1);
		await ports.run({ id: "outside-180", createdAt: daysAgo(181) });
		await ports.run({ id: "inside-300", createdAt: daysAgo(299) });
		await ports.run({ id: "outside-300", createdAt: daysAgo(301) });
		await ports.run({ id: "newest", createdAt: daysAgo(1) });
		await ports.walkerMovedOn();

		ports.ground.viewRanges = [7, 30, 150];
		expect((await sweep()).forgot).toEqual(["outside-300"]);
		ports.ground.viewRanges = [7, 30, 90];
		expect((await sweep()).forgot).toEqual(["inside-300", "outside-180"]);
	});

	test("keeps as many runs of each flow as the setting says", async () => {
		const { ports, sweep } = await setup(20);
		for (let i = 0; i < 4; i++) {
			await ports.run({ id: `run-${i}`, createdAt: daysAgo(900 - i) });
		}
		await ports.walkerMovedOn();
		expect((await sweep()).forgot).toEqual([]);

		ports.ground.runsToKeepPerFlow = 1;
		expect((await sweep()).forgot).toEqual(["run-0", "run-1", "run-2"]);
		expect(await ports.rowsOf("run-3")).toBe(ROWS);
	});

	test("compacts the database file once a sweep leaves most of it free", async () => {
		const { ports, sweep } = await setup();
		await ports.run({ id: "run-old", createdAt: daysAgo(400) });
		await ports.fill("run-old", 40 * MIB);
		await ports.run({ id: "run-2", createdAt: daysAgo(300) });
		await ports.run({ id: "run-3", createdAt: daysAgo(200) });
		await ports.walkerMovedOn();

		expect(await sweep()).toMatchObject({
			forgot: ["run-old"],
			compacted: true,
		});
		const space = await ports.runHistoryStore.space();
		expect(space.free).toBe(0);
		expect(space.size).toBeLessThan(8 * MIB);
		expect(await ports.rowsOf("run-3")).toBe(ROWS);
	});

	test("waits with the compaction while a run is at work, and compacts at a later sweep", async () => {
		const { ports, sweep } = await setup();
		await ports.run({ id: "run-old", createdAt: daysAgo(400) });
		await ports.fill("run-old", 40 * MIB);
		await ports.run({ id: "run-2", createdAt: daysAgo(300) });
		await ports.run({ id: "run-3", createdAt: daysAgo(200) });
		await ports.walkerMovedOn();
		ports.runs.active.add("run-3");

		expect(await sweep()).toMatchObject({
			forgot: ["run-old"],
			compacted: false,
		});
		expect((await ports.runHistoryStore.space()).free).toBeGreaterThan(
			32 * MIB,
		);

		ports.runs.active.clear();
		expect(await sweep()).toEqual({
			forgot: [],
			files: [],
			artifacts: { runs: 0, bytes: 0 },
			compacted: true,
		});
		expect((await ports.runHistoryStore.space()).free).toBe(0);
	});

	test("never compacts on a Host, and keeps the free space for new rows", async () => {
		const { ports, sweep } = await setup();
		ports.ground.host = true;
		await ports.run({ id: "run-old", createdAt: daysAgo(400) });
		await ports.fill("run-old", 40 * MIB);
		await ports.run({ id: "run-2", createdAt: daysAgo(300) });
		await ports.run({ id: "run-3", createdAt: daysAgo(200) });
		await ports.walkerMovedOn();

		expect(await sweep()).toMatchObject({
			forgot: ["run-old"],
			compacted: false,
		});
		expect(await sweep()).toMatchObject({ compacted: false });
		expect((await ports.runHistoryStore.space()).free).toBeGreaterThan(
			32 * MIB,
		);
		expect(await ports.rowsOf("run-3")).toBe(ROWS);
	});

	test("leaves a file alone when the space a sweep frees is small", async () => {
		const { ports, sweep } = await setup();
		await ports.run({ id: "run-old", createdAt: daysAgo(400) });
		await ports.fill("run-old", 4 * MIB);
		await ports.run({ id: "run-2", createdAt: daysAgo(300) });
		await ports.run({ id: "run-3", createdAt: daysAgo(200) });
		await ports.walkerMovedOn();

		expect(await sweep()).toMatchObject({
			forgot: ["run-old"],
			compacted: false,
		});
		expect((await ports.runHistoryStore.space()).free).toBeGreaterThan(3 * MIB);
	});
});
