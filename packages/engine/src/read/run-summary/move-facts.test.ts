import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { project, runFacts, runFactsFilled } from "@nightshift/db/schema";
import { asDate } from "@nightshift/time";
import { eq } from "drizzle-orm";
import { foldRun } from "../../log";
import { promptKey } from "../../log/state/fold-session";
import { runEvents } from "../../testing/run-events";
import { testRunLog } from "../../testing/run-log";
import { insertRunRows } from "../../testing/run-rows";
import { createSandbox, type Sandbox } from "../../testing/test-support";
import { noEventsFacts } from "./list-facts";
import { storedMoveFacts } from "./move-facts";
import {
	runFacts as factsOf,
	listedFacts,
	NO_COPIES,
	toSummary,
} from "./run-summary";

const SECRET_PROMPT = "Read the open item 4711 and say if it is safe to close.";

function asked(prompt: string, outcome = "pass") {
	return runEvents()
		.runStarted()
		.stepStarted("s1", "worker")
		.sessionStarted("s1", "x1", { prompt })
		.sessionEnded("s1", "x1", "finished", 0.4, { costSource: "reported" })
		.stepEnded("s1", outcome as "pass")
		.ended("finished");
}

const movesOf = (log: { events: Parameters<typeof foldRun>[0] }) =>
	factsOf(foldRun(log.events)).moves;

describe("the fingerprint of a prompt", () => {
	test("is equal for equal prompts, and differs for different prompts", () => {
		expect(promptKey(SECRET_PROMPT)).toBe(promptKey(SECRET_PROMPT));
		expect(promptKey(SECRET_PROMPT)).not.toBe(promptKey(`${SECRET_PROMPT} `));
		expect(promptKey(SECRET_PROMPT)).toMatch(/^[0-9a-f]{16}$/);
	});
});

describe("what a run keeps for the hints of the flow row", () => {
	test("an agent step keeps the fingerprint of its prompt, its outcome and its cost", () => {
		expect(movesOf(asked(SECRET_PROMPT)).asks).toEqual([
			{
				nodeId: "worker",
				prompt: promptKey(SECRET_PROMPT),
				outcome: "pass",
				usd: 0.4,
			},
		]);
	});

	test("two runs with the same prompt keep the same fingerprint, and another prompt another one", () => {
		const first = movesOf(asked(SECRET_PROMPT)).asks[0]?.prompt;
		expect(movesOf(asked(SECRET_PROMPT, "fail")).asks[0]?.prompt).toBe(
			first as string,
		);
		expect(movesOf(asked("Another question")).asks[0]?.prompt).not.toBe(first);
	});

	test("the facts of a run hold no word of the prompt", () => {
		const facts = listedFacts(
			factsOf(foldRun(asked(SECRET_PROMPT).events)),
			() => NO_COPIES,
		);
		const text = JSON.stringify(facts);
		expect(text).toContain(promptKey(SECRET_PROMPT));
		expect(text).not.toContain("4711");
		expect(text).not.toContain("safe to close");
	});

	test("a step that ended without an answer, or that continued a session, keeps no question", () => {
		const failed = asked(SECRET_PROMPT, "error");
		const continued = runEvents()
			.runStarted()
			.stepStarted("s1", "worker")
			.sessionStarted("s1", "x1", { prompt: "Go on", resumeSessionId: "h" })
			.sessionEnded("s1", "x1")
			.stepEnded("s1")
			.ended("finished");
		const command = runEvents()
			.runStarted()
			.stepStarted("s1", "check")
			.stepEnded("s1")
			.ended("finished");
		expect(movesOf(failed).asks).toEqual([]);
		expect(movesOf(continued).asks).toEqual([]);
		expect(movesOf(command).asks).toEqual([]);
	});

	test("a Gate keeps who answered it: a person, its deadline, or nobody when its run ended", () => {
		const by = (who: "person" | "deadline") =>
			runEvents()
				.runStarted()
				.stepStarted("g1", "gate")
				.push(
					"GateOpened",
					{
						question: "Ship it?",
						choices: [{ name: "approve" }],
						...(who === "deadline"
							? { deadline: { at: 5000, choose: "approve" } }
							: {}),
					},
					{ stepId: "g1" },
				)
				.push(
					"Scored",
					{ score: "gate_decision", value: 1, label: "approve", by: who },
					{ stepId: "g1" },
				)
				.stepEnded("g1", "approve" as "pass")
				.ended("finished");
		const left = runEvents()
			.runStarted()
			.stepStarted("g1", "gate")
			.gateOpened("g1")
			.ended("stopped");
		expect(movesOf(by("person")).gates).toEqual([
			{ nodeId: "gate", by: "person", deadline: false },
		]);
		expect(movesOf(by("deadline")).gates).toEqual([
			{ nodeId: "gate", by: "deadline", deadline: true },
		]);
		expect(movesOf(left).gates).toEqual([
			{ nodeId: "gate", by: null, deadline: false },
		]);
	});

	test("a Gate that opened again after a resume counts once, with its last answer", () => {
		const log = runEvents()
			.runStarted()
			.stepStarted("g1", "gate")
			.gateOpened("g1")
			.ended("interrupted")
			.resumed("gate", "g1")
			.gateOpened("g1")
			.push(
				"Scored",
				{ score: "gate_decision", value: 1, label: "approve", by: "person" },
				{ stepId: "g1" },
			)
			.stepEnded("g1", "approve" as "pass")
			.ended("finished");
		expect(movesOf(log).gates).toEqual([
			{ nodeId: "gate", by: "person", deadline: false },
		]);
	});

	test("a run summary does not carry them", () => {
		const facts = listedFacts(
			factsOf(foldRun(asked(SECRET_PROMPT).events)),
			() => NO_COPIES,
		);
		const summary = toSummary(
			{
				id: "r1",
				projectId: "p",
				startedBy: null,
				flowName: "f",
				title: "t",
				worktreePath: "/w",
				branch: "b",
				baseRef: "main",
				createdAt: asDate(0),
			},
			facts,
			new Map(),
			{ id: "d", name: "Mac" } as Parameters<typeof toSummary>[3],
		);
		expect(Object.keys(summary)).not.toContain("moves");
		expect(JSON.stringify(summary)).not.toContain(promptKey(SECRET_PROMPT));
		expect(Object.keys(noEventsFacts())).toContain("moves");
	});
});

describe("the stored facts of runs", () => {
	let sandbox: Sandbox;
	beforeEach(async () => {
		sandbox = await createSandbox();
		await sandbox.db
			.insert(project)
			.values({ id: "p", spaceId: sandbox.spaceId, name: "p" });
		await insertRunRows(sandbox.db, {
			id: "r1",
			spaceId: sandbox.spaceId,
			projectId: "p",
			flow: "{}",
			title: "r1",
			worktreePath: "/w",
			branch: "b",
			baseRef: "main",
			walkerId: sandbox.deviceId,
			deviceId: sandbox.deviceId,
			deviceNames: JSON.stringify({ [sandbox.deviceId]: "Mac" }),
		});
	});
	afterEach(async () => {
		await sandbox.cleanup();
	});

	const newLog = () =>
		testRunLog(sandbox.db, {
			walkerId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		});

	async function written() {
		const log = newLog();
		for (const e of asked(SECRET_PROMPT).events) {
			await log.append({
				type: e.type,
				payload: e.payload,
				runId: "r1",
				stepId: e.stepId,
				sessionId: e.sessionId,
			} as Parameters<typeof log.append>[0]);
		}
	}

	test("the run log writes them with the events, and a reader gets them by run", async () => {
		await written();

		const facts = await storedMoveFacts(sandbox.db, sandbox.spaceId, ["r1"]);

		expect(facts.get("r1")?.asks).toEqual([
			{
				nodeId: "worker",
				prompt: promptKey(SECRET_PROMPT),
				outcome: "pass",
				usd: 0.4,
			},
		]);
		expect(await storedMoveFacts(sandbox.db, "another-space", ["r1"])).toEqual(
			new Map(),
		);
	});

	test("a run of an older version gets them at the next start, from its stored events", async () => {
		await written();
		await sandbox.db
			.update(runFacts)
			.set({ version: 2, facts: "{}" })
			.where(eq(runFacts.runId, "r1"));
		await sandbox.db.delete(runFactsFilled);
		expect(await storedMoveFacts(sandbox.db, sandbox.spaceId, ["r1"])).toEqual(
			new Map(),
		);

		expect(await newLog().filled()).toBe(1);

		const facts = await storedMoveFacts(sandbox.db, sandbox.spaceId, ["r1"]);
		expect(facts.get("r1")?.asks[0]?.prompt).toBe(promptKey(SECRET_PROMPT));
	});
});
