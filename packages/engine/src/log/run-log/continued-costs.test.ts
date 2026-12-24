import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentUsage } from "@nightshift/agents/types";
import { copyDatabase, createDb } from "@nightshift/db";
import {
	event,
	project,
	runFacts,
	sessionCostCorrected,
} from "@nightshift/db/schema";
import { asDate, instant, parseInstant } from "@nightshift/time";
import { and, asc, eq, sql } from "drizzle-orm";
import { listFactsOfRuns } from "../../read";
import { testRunLog } from "../../testing/run-log";
import { insertRunRows } from "../../testing/run-rows";
import { createSandbox, type Sandbox } from "../../testing/test-support";
import type { EventInput, LoggedEvent } from "../events/events";
import { createRunHistory } from "../history/history";
import { sessionCost } from "../state/cost";
import type { RunState } from "../state/run-state";
import { createRunBus } from "../transcript/bus";
import { continuedCostFixes, type TokenPrice } from "./continued-costs";
import type { ForeignEvent } from "./run-log";

const centPerOutputToken: TokenPrice = (usage) => usage.outputTokens / 100;

let sandbox: Sandbox;
let info: ReturnType<typeof spyOn<Console, "info">>;
beforeEach(async () => {
	info = spyOn(console, "info").mockImplementation(() => {});
	sandbox = await createSandbox();
	await sandbox.db
		.insert(project)
		.values({ id: "p", spaceId: sandbox.spaceId, name: "p" });
	await insertRunRows(
		sandbox.db,
		["r1", "r2", "r3"].map((id) => ({
			id,
			spaceId: sandbox.spaceId,
			projectId: "p",
			flow: "{}",
			title: id,
			worktreePath: "/w",
			branch: "b",
			baseRef: "main",
			walkerId: sandbox.deviceId,
			deviceId: sandbox.deviceId,
			deviceNames: JSON.stringify({ [sandbox.deviceId]: "Mac" }),
		})),
	);
});
afterEach(async () => {
	info.mockRestore();
	await sandbox.cleanup();
});

const newLog = () =>
	testRunLog(sandbox.db, {
		walkerId: sandbox.deviceId,
		dataDir: sandbox.dataDir,
		price: centPerOutputToken,
	});

type Log = ReturnType<typeof newLog>;

const runStarted = (runId: string): EventInput<"RunStarted"> => ({
	type: "RunStarted",
	runId,
	payload: {
		projectId: "p",
		flowName: "f",
		title: "t",
		start: "a",
		inputs: {},
	},
});

const runEnded = (runId: string): EventInput<"RunEnded"> => ({
	type: "RunEnded",
	runId,
	payload: { status: "finished", reason: null, endReason: "finished" },
});

const stepStarted = (
	runId: string,
	stepId: string,
): EventInput<"StepStarted"> => ({
	type: "StepStarted",
	runId,
	stepId,
	payload: {
		nodeId: "a",
		nodeType: "agent",
		visit: 1,
		transcriptPath: `/t/${stepId}.ndjson`,
		logPath: null,
		scope: null,
		deviceId: "d-here",
	},
});

type Call = {
	id: string;
	harnessSession: string;
	continues?: true;
	model?: string | null;
	outputTokens?: number;
	reported?: number;
	failed?: true;
};

function sessionEvents(runId: string, stepId: string, call: Call) {
	const at = { runId, stepId, sessionId: call.id };
	const usage: AgentUsage = {
		inputTokens: 100,
		outputTokens: call.outputTokens ?? 10,
	};
	const start: EventInput<"SessionStarted"> = {
		...at,
		type: "SessionStarted",
		payload: {
			prompt: "Go",
			resumeSessionId: call.continues ? call.harnessSession : null,
			harness: "claude-code",
		},
	};
	const assigned: EventInput<"HarnessSessionAssigned"> = {
		...at,
		type: "HarnessSessionAssigned",
		payload: {
			harnessSessionId: call.harnessSession,
			model: call.model === undefined ? "some-model" : call.model,
		},
	};
	const end: EventInput<"SessionEnded"> = {
		...at,
		type: "SessionEnded",
		payload: call.failed
			? {
					outcome: "failed",
					error: "The network went away.",
					errorKind: "network",
					usage: null,
					costUsd: null,
					costSource: null,
					resetAt: null,
				}
			: {
					outcome: "finished",
					error: null,
					errorKind: null,
					usage,
					costUsd: call.reported ?? null,
					costSource: "reported",
					resetAt: null,
				},
	};
	return [start, assigned, end];
}

async function write(log: Log, inputs: readonly EventInput<never>[]) {
	for (const input of inputs) await log.append(input);
}

const asInputs = (inputs: readonly unknown[]) =>
	inputs as readonly EventInput<never>[];

async function storedHistory(): Promise<void> {
	const log = newLog();
	await write(
		log,
		asInputs([
			runStarted("r1"),
			stepStarted("r1", "s1"),
			...sessionEvents("r1", "s1", {
				id: "x1",
				harnessSession: "h1",
				reported: 1,
			}),
			...sessionEvents("r1", "s1", {
				id: "x2",
				harnessSession: "h1",
				continues: true,
				reported: 1.4,
			}),
			...sessionEvents("r1", "s1", {
				id: "x3",
				harnessSession: "h1",
				continues: true,
				reported: 2,
			}),
			...sessionEvents("r1", "s1", {
				id: "y1",
				harnessSession: "h2",
				failed: true,
			}),
			...sessionEvents("r1", "s1", {
				id: "y2",
				harnessSession: "h2",
				continues: true,
				outputTokens: 30,
				reported: 5,
			}),
			...sessionEvents("r1", "s1", {
				id: "z1",
				harnessSession: "h3",
				reported: 0.7,
			}),
			runEnded("r1"),
			runStarted("r2"),
			stepStarted("r2", "s2"),
			...sessionEvents("r2", "s2", {
				id: "a1",
				harnessSession: "h4",
				reported: 0.5,
			}),
			...sessionEvents("r2", "s2", {
				id: "a2",
				harnessSession: "h4",
				continues: true,
				reported: 0.8,
			}),
			runStarted("r3"),
			stepStarted("r3", "s3"),
			...sessionEvents("r3", "s3", {
				id: "n1",
				harnessSession: "h5",
				failed: true,
			}),
			...sessionEvents("r3", "s3", {
				id: "n2",
				harnessSession: "h5",
				continues: true,
				model: null,
				reported: 3,
			}),
			runEnded("r3"),
		]),
	);
	await notYetCorrected();
}

async function notYetCorrected(): Promise<void> {
	await sandbox.db.update(sessionCostCorrected).set({
		through: sql`(select max(${event.seq}) from ${event})`,
		correctedAt: null,
	});
}

const sumOf = (run: RunState) =>
	[...run.sessions.values()].reduce((usd, s) => usd + sessionCost(s).usd, 0);

async function total(log: Log, runIds = ["r1", "r2", "r3"]): Promise<number> {
	let usd = 0;
	for (const runId of runIds) usd += sumOf(await log.state(runId));
	return usd;
}

async function storedCosts() {
	const rows = await sandbox.db
		.select()
		.from(event)
		.where(eq(event.type, "SessionEnded"))
		.orderBy(asc(event.seq));
	return Object.fromEntries(
		rows.map((row) => {
			const payload = JSON.parse(row.payload);
			return [row.sessionId, [payload.costUsd, payload.costSource]];
		}),
	);
}

async function factsCost(runId: string) {
	const [row] = await sandbox.db
		.select()
		.from(runFacts)
		.where(eq(runFacts.runId, runId));
	const facts = JSON.parse(row?.facts ?? "{}");
	return [facts.costUsd, facts.costEstimated];
}

async function foldedCost(runId: string) {
	const facts = await listFactsOfRuns().of(
		await newLog().state(runId),
		async () => ({ flow: "{}", bodyFlows: "{}" }),
	);
	const { costUsd, costEstimated } = JSON.parse(JSON.stringify(facts));
	return [costUsd, costEstimated];
}

const copies = () => {
	try {
		return readdirSync(join(sandbox.root, "backups")).filter((name) =>
			name.startsWith("before-session-cost-corrected-"),
		);
	} catch {
		return [];
	}
};

describe("the cost of continued sessions in stored history", () => {
	test("a continued session keeps the growth of the reported total, or the price of its tokens", async () => {
		await storedHistory();
		expect(await total(newLog())).toBeCloseTo(
			1 + 1.4 + 2 + 5 + 0.7 + 0.5 + 0.8 + 3,
			9,
		);

		const log = newLog();
		await log.corrected();
		expect(info.mock.calls.map(([line]) => String(line))).toEqual([
			expect.stringMatching(
				/^Correction session-cost-corrected: gave 4 SessionEnded events of continued agent sessions in 2 runs the cost of their own session\. They held the running total of the agent\. Their sum went from \$9\.20 to \$1\.60\. 3 took the growth of the reported total, and 1 the price of their tokens\. 1 more keep their value, because their tokens have no price\. A corrected cost is marked as estimated\. The copy of the database: .*before-session-cost-corrected-.*\.db$/,
			),
		]);

		const stored = await storedCosts();
		expect(stored.x1).toEqual([1, "reported"]);
		expect(stored.x2?.[0]).toBeCloseTo(0.4, 9);
		expect(stored.x2?.[1]).toBe("estimated");
		expect(stored.x3?.[0]).toBeCloseTo(0.6, 9);
		expect(stored.x3?.[1]).toBe("estimated");
		expect(stored.y2).toEqual([0.3, "estimated"]);
		expect(stored.z1).toEqual([0.7, "reported"]);
		expect(stored.a2?.[0]).toBeCloseTo(0.3, 9);
		expect(stored.n2).toEqual([3, "reported"]);
		expect(await total(log)).toBeCloseTo(
			1 + 0.4 + 0.6 + 0.3 + 0.7 + 0.5 + 0.3 + 3,
			9,
		);
		expect(await total(newLog())).toBeCloseTo(6.8, 9);
	});

	test("the list facts of a corrected run show the corrected cost", async () => {
		await storedHistory();
		expect((await factsCost("r1"))[0]).toBeCloseTo(10.1, 9);

		await newLog().corrected();

		const [usd, estimated] = await factsCost("r1");
		expect(usd).toBeCloseTo(3, 9);
		expect(estimated).toBe(true);
		expect((await factsCost("r2"))[0]).toBeCloseTo(0.8, 9);
		expect(await factsCost("r3")).toEqual([3, false]);
	});

	test("the list facts of a corrected run hold the cost that its stored events add up to", async () => {
		await write(
			newLog(),
			asInputs([
				runStarted("r1"),
				stepStarted("r1", "s1"),
				...sessionEvents("r1", "s1", {
					id: "x1",
					harnessSession: "h1",
					reported: 0.1,
				}),
				...sessionEvents("r1", "s1", {
					id: "x2",
					harnessSession: "h1",
					continues: true,
					reported: 0.3,
				}),
				runEnded("r1"),
			]),
		);
		await notYetCorrected();

		await newLog().corrected();

		expect(await factsCost("r1")).toEqual(await foldedCost("r1"));
	});

	test("a second start changes nothing, and makes no second copy", async () => {
		await storedHistory();
		await newLog().corrected();
		const first = await storedCosts();
		const [mark] = await sandbox.db.select().from(sessionCostCorrected);
		expect(mark?.correctedAt).not.toBeNull();

		await newLog().corrected();
		expect(await storedCosts()).toEqual(first);
		expect(copies()).toHaveLength(1);

		await sandbox.db.update(sessionCostCorrected).set({ correctedAt: null });
		await newLog().corrected();
		expect(await storedCosts()).toEqual(first);
		expect(copies()).toHaveLength(1);
	});

	test("the copy of the database keeps the values from before", async () => {
		await storedHistory();
		await newLog().corrected();

		const [name] = copies();
		const copy = createDb({
			DATABASE_URL: `file:${join(sandbox.root, "backups", name ?? "")}`,
		});
		try {
			const rows = await copy
				.select({ sessionId: event.sessionId, payload: event.payload })
				.from(event)
				.where(eq(event.type, "SessionEnded"));
			const cost = (id: string) =>
				JSON.parse(rows.find((row) => row.sessionId === id)?.payload ?? "{}");
			expect(cost("x3")).toMatchObject({ costUsd: 2, costSource: "reported" });
			expect(cost("y2")).toMatchObject({ costUsd: 5, costSource: "reported" });
		} finally {
			copy.$client.close();
		}
	});

	test("a run that is open keeps each cost once, with a session that ends during the correction", async () => {
		await storedHistory();
		const log = newLog();
		const ending = sessionEvents("r2", "s2", {
			id: "a3",
			harnessSession: "h4",
			continues: true,
			reported: 0.25,
		});

		await Promise.all([log.corrected(), write(log, asInputs(ending))]);

		expect(sumOf(await log.state("r2"))).toBeCloseTo(0.5 + 0.3 + 0.25, 9);
		expect((await storedCosts()).a3).toEqual([0.25, "reported"]);
		expect((await factsCost("r2"))[0]).toBeCloseTo(1.05, 9);
		expect(sumOf(await newLog().state("r2"))).toBeCloseTo(1.05, 9);
	});

	test("a session that the new version ended before the correction ran keeps its reported cost", async () => {
		await storedHistory();
		await write(
			newLog(),
			asInputs(
				sessionEvents("r2", "s2", {
					id: "a3",
					harnessSession: "h4",
					continues: true,
					reported: 0.25,
				}),
			),
		);

		await newLog().corrected();

		const stored = await storedCosts();
		expect(stored.a3).toEqual([0.25, "reported"]);
		expect(stored.a2?.[0]).toBeCloseTo(0.3, 9);
	});

	test("an older copy of a corrected event that arrives again does not replace it", async () => {
		await storedHistory();
		const [before] = await sandbox.db
			.select()
			.from(event)
			.where(and(eq(event.sessionId, "x3"), eq(event.type, "SessionEnded")));
		const older: ForeignEvent = {
			spaceId: before?.spaceId ?? "",
			runId: "r1",
			stepId: before?.stepId ?? null,
			sessionId: "x3",
			type: "SessionEnded",
			payload: before?.payload ?? "",
			at: instant(before?.at ?? asDate(0)),
			walkerId: before?.walkerId ?? "",
			walkerSeq: before?.walkerSeq ?? 0,
		};
		expect(JSON.parse(older.payload).costUsd).toBe(2);
		const log = newLog();
		await log.corrected();

		expect(await log.ingest([older])).toEqual([]);

		expect((await storedCosts()).x3?.[1]).toBe("estimated");
		expect((await factsCost("r1"))[0]).toBeCloseTo(3, 9);
		expect(sumOf(await log.state("r1"))).toBeCloseTo(3, 9);
	});

	test("the rows that leave for another computer wait for the correction", async () => {
		await storedHistory();
		const log = newLog();
		const history = createRunHistory({
			db: sandbox.db,
			dataDir: sandbox.dataDir,
			log,
			bus: createRunBus(),
		});

		const { rows } = await history.rowsAfter({
			spaces: [sandbox.spaceId],
			cursors: {},
		});

		const sent = rows.events.find(
			(row) => row.sessionId === "x3" && row.type === "SessionEnded",
		);
		expect(JSON.parse(sent?.payload ?? "{}")).toMatchObject({
			costSource: "estimated",
		});
	});

	async function growthThenTokens(): Promise<void> {
		await write(
			newLog(),
			asInputs([
				runStarted("r2"),
				stepStarted("r2", "s2"),
				...sessionEvents("r2", "s2", {
					id: "a1",
					harnessSession: "h4",
					reported: 0.5,
				}),
				...sessionEvents("r2", "s2", {
					id: "a2",
					harnessSession: "h4",
					continues: true,
					reported: 0.8,
				}),
				runEnded("r2"),
				runStarted("r1"),
				stepStarted("r1", "s1"),
				...sessionEvents("r1", "s1", {
					id: "y1",
					harnessSession: "h2",
					failed: true,
				}),
				...sessionEvents("r1", "s1", {
					id: "y2",
					harnessSession: "h2",
					continues: true,
					outputTokens: 30,
					reported: 5,
				}),
				runEnded("r1"),
			]),
		);
		await sandbox.db.update(sessionCostCorrected).set({
			through: sql`(select max(${event.seq}) from ${event})`,
			correctedAt: null,
		});
	}

	const backups = () => {
		try {
			return readdirSync(join(sandbox.root, "backups")).sort();
		} catch {
			return [];
		}
	};

	const costsIn = async (file: string) => {
		const copy = createDb({
			DATABASE_URL: `file:${join(sandbox.root, "backups", file)}`,
		});
		try {
			const rows = await copy
				.select({ sessionId: event.sessionId, payload: event.payload })
				.from(event)
				.where(eq(event.type, "SessionEnded"));
			return Object.fromEntries(
				rows.map((row) => [row.sessionId, JSON.parse(row.payload).costUsd]),
			);
		} finally {
			copy.$client.close();
		}
	};

	test("three starts that fail half way and a good one make one copy, and it holds the values from before", async () => {
		await growthThenTokens();
		const warned = spyOn(console, "error").mockImplementation(() => {});
		try {
			for (const _ of [1, 2, 3]) {
				let asked = 0;
				const failing = testRunLog(sandbox.db, {
					walkerId: sandbox.deviceId,
					dataDir: sandbox.dataDir,
					price: (usage) => {
						asked++;
						if (asked > 1) throw new Error("The write failed.");
						return usage.outputTokens / 100;
					},
				});
				await failing.corrected();
				const [mark] = await sandbox.db.select().from(sessionCostCorrected);
				expect(mark?.correctedAt).toBeNull();
				expect(backups()).toHaveLength(1);
				expect(backups()[0]).toStartWith("held-session-cost-corrected-");
			}
			expect(warned).toHaveBeenCalledTimes(3);
		} finally {
			warned.mockRestore();
		}
		const half = await storedCosts();
		expect(half.a2?.[0]).toBeCloseTo(0.3, 9);
		expect(half.y2).toEqual([5, "reported"]);

		await newLog().corrected();

		expect((await storedCosts()).y2).toEqual([0.3, "estimated"]);
		const [copy] = backups();
		expect(backups()).toHaveLength(1);
		expect(copy).toStartWith("before-session-cost-corrected-");
		expect(await costsIn(copy as string)).toMatchObject({ a2: 0.8, y2: 5 });
	});

	test("the copy with the values from before stays while other copies come and go, until the correction is done", async () => {
		await growthThenTokens();
		const warned = spyOn(console, "error").mockImplementation(() => {});
		try {
			await testRunLog(sandbox.db, {
				walkerId: sandbox.deviceId,
				dataDir: sandbox.dataDir,
				price: () => {
					throw new Error("No price list.");
				},
			}).corrected();
			expect(backups()).toEqual([]);
			let asked = 0;
			await testRunLog(sandbox.db, {
				walkerId: sandbox.deviceId,
				dataDir: sandbox.dataDir,
				price: (usage) => {
					asked++;
					if (asked > 1) throw new Error("The write failed.");
					return usage.outputTokens / 100;
				},
			}).corrected();
		} finally {
			warned.mockRestore();
		}
		for (const day of [1, 2, 3, 4]) {
			await copyDatabase(
				sandbox.db,
				join(sandbox.root, "backups"),
				"another-change",
				parseInstant(`2027-01-0${day}T00:00:00.000Z`),
			);
		}
		const held = backups().filter((name) => name.startsWith("held-"));
		expect(held).toHaveLength(1);
		expect(backups()).toHaveLength(4);
		expect(await costsIn(held[0] as string)).toMatchObject({ a2: 0.8, y2: 5 });
	});

	test("no room for the copy: one line says so, nothing is corrected, and the next start with room corrects", async () => {
		await storedHistory();
		const before = await storedCosts();
		const warned = spyOn(console, "warn").mockImplementation(() => {});
		let looked = 0;
		try {
			for (const _ of [1, 2]) {
				await testRunLog(sandbox.db, {
					walkerId: sandbox.deviceId,
					dataDir: sandbox.dataDir,
					price: centPerOutputToken,
					copyRoom: async () => {
						looked++;
						return 1_000;
					},
				}).corrected();
			}
			expect(warned.mock.calls.map(([line]) => String(line))).toEqual([
				expect.stringMatching(
					/^Night Shift did not correct the cost of 4 continued agent sessions, because it could not copy the database first\. The copy needs \d+ MB, and the disk of .*backups has 1 MB free\. Free the space, then start Night Shift again\. The costs stay as they are until then\.$/,
				),
				expect.stringContaining("could not copy the database first"),
			]);
		} finally {
			warned.mockRestore();
		}
		expect(looked).toBe(2);
		expect(await storedCosts()).toEqual(before);
		expect(backups()).toEqual([]);
		const [mark] = await sandbox.db.select().from(sessionCostCorrected);
		expect(mark?.correctedAt).toBeNull();

		await newLog().corrected();

		expect((await storedCosts()).x3?.[1]).toBe("estimated");
		expect(copies()).toHaveLength(1);
	});

	test("a copy that cannot be written for another reason says the reason in one line", async () => {
		await storedHistory();
		writeFileSync(join(sandbox.root, "backups"), "in the way");
		const warned = spyOn(console, "warn").mockImplementation(() => {});
		try {
			await newLog().corrected();
			expect(warned.mock.calls.map(([line]) => String(line))).toEqual([
				expect.stringMatching(
					/^Night Shift did not correct the cost of 4 continued agent sessions, because it could not copy the database first\. The reason: .+\. Fix that, then start Night Shift again\. The costs stay as they are until then\.$/,
				),
			]);
		} finally {
			warned.mockRestore();
		}
		expect((await storedCosts()).x3).toEqual([2, "reported"]);
	});

	test("a database with no continued session gets no copy, and is marked as done", async () => {
		const log = newLog();
		await write(
			log,
			asInputs([
				runStarted("r1"),
				stepStarted("r1", "s1"),
				...sessionEvents("r1", "s1", {
					id: "x1",
					harnessSession: "h1",
					reported: 1,
				}),
			]),
		);
		await sandbox.db.update(sessionCostCorrected).set({
			through: sql`(select max(${event.seq}) from ${event})`,
		});

		await newLog().filled();

		expect(copies()).toEqual([]);
		const [mark] = await sandbox.db.select().from(sessionCostCorrected);
		expect(mark?.correctedAt).not.toBeNull();
		expect((await storedCosts()).x1).toEqual([1, "reported"]);
	});
});

describe("the rule for one run", () => {
	const at = { runId: "r", stepId: "s" };
	let seq = 0;
	const logged = (inputs: readonly unknown[]): LoggedEvent[] =>
		(inputs as LoggedEvent[]).map((input) => ({
			...input,
			seq: ++seq,
			at: 1_000,
		}));
	const usage = (more: Partial<AgentUsage> = {}): AgentUsage => ({
		inputTokens: 100,
		outputTokens: 10,
		...more,
	});
	const call = (
		id: string,
		harness: string | undefined,
		costUsd: number | null,
		used: AgentUsage,
		resumeSessionId: string | null = "h",
	) => [
		{
			...at,
			sessionId: id,
			type: "SessionStarted",
			payload: { prompt: "Go", resumeSessionId, harness },
		},
		{
			...at,
			sessionId: id,
			type: "HarnessSessionAssigned",
			payload: { harnessSessionId: "h", model: "m" },
		},
		{
			...at,
			sessionId: id,
			type: "SessionEnded",
			payload: {
				outcome: "finished",
				error: null,
				errorKind: null,
				usage: used,
				costUsd,
				costSource: costUsd === null ? null : "reported",
				resetAt: null,
			},
		},
	];

	test("the cache writes of a Claude Code session without a 1-hour count are priced as 1-hour writes", () => {
		const priced: AgentUsage[] = [];
		const price: TokenPrice = (used) => {
			priced.push(used);
			return 0.1;
		};
		continuedCostFixes(
			logged(call("a", "claude-code", 4, usage({ cacheWriteTokens: 50 }))),
			Number.MAX_SAFE_INTEGER,
			price,
		);
		continuedCostFixes(
			logged(
				call(
					"a",
					"claude-code",
					4,
					usage({ cacheWriteTokens: 50, cacheWrite1hTokens: 20 }),
				),
			),
			Number.MAX_SAFE_INTEGER,
			price,
		);
		continuedCostFixes(
			logged(call("a", "copilot", 4, usage({ cacheWriteTokens: 50 }))),
			Number.MAX_SAFE_INTEGER,
			price,
		);
		expect(priced.map((used) => used.cacheWrite1hTokens)).toEqual([
			50,
			20,
			undefined,
		]);
	});

	const fixedFor = (harness: string | undefined) =>
		continuedCostFixes(
			logged([
				...call("a", harness, 0.5, usage(), null),
				...call("b", harness, 0.6, usage()),
			]),
			Number.MAX_SAFE_INTEGER,
			() => 0.01,
		).fixes.map(({ was, costUsd }) => [was, Number(costUsd.toFixed(2))]);

	test("Claude Code and the agents that speak ACP stored the running total: their rows are corrected", () => {
		for (const harness of [
			"claude-code",
			"copilot",
			"gemini",
			"cursor",
			"acp:goose",
		]) {
			expect([harness, fixedFor(harness)]).toEqual([harness, [[0.6, 0.1]]]);
		}
	});

	test("a continued OpenCode session of 0.50 then 0.60 keeps 0.50 and 0.60", () => {
		expect(fixedFor("opencode")).toEqual([]);
	});

	test("Codex, Grok Build and pi rows stay, and so does a row that names no agent", () => {
		for (const harness of [
			"codex",
			"grok-build",
			"pi",
			"new-agent",
			undefined,
		]) {
			expect([harness, fixedFor(harness)]).toEqual([harness, []]);
		}
	});

	test("a correction never raises a cost, and a total that fell takes the price of the tokens", () => {
		const events = logged([
			...call("a", "claude-code", 2, usage(), null),
			...call("b", "claude-code", 1.5, usage()),
			...call("c", "claude-code", 0.05, usage()),
		]);
		const { fixes } = continuedCostFixes(
			events,
			Number.MAX_SAFE_INTEGER,
			() => 0.1,
		);
		expect(fixes.map(({ was, costUsd, by }) => [was, costUsd, by])).toEqual([
			[1.5, 0.1, "tokens"],
			[0.05, 0.05, "tokens"],
		]);
	});

	test("a session after the last stored event of the older version stays", () => {
		const events = logged([
			...call("a", "claude-code", 2, usage(), null),
			...call("b", "claude-code", 3, usage()),
			...call("c", "claude-code", 0.4, usage()),
		]);
		const through = events[5]?.seq ?? 0;
		const { fixes } = continuedCostFixes(events, through, () => 0.1);
		expect(fixes.map(({ was, costUsd }) => [was, costUsd])).toEqual([[3, 1]]);
	});
});
