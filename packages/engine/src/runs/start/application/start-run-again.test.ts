import { describe, expect, test } from "bun:test";
import { RunRefusal, WALKED_ELSEWHERE } from "../../../run-status";
import {
	FINISHED,
	NO_SAVED_FLOW,
	NO_TEST_RUN_AGAIN,
	NOT_ENDED,
} from "../domain/kept-steps";
import {
	ADA,
	afterEarlierRun,
	againRules,
	COMMIT,
	EARLIER,
	line,
	SIX,
	SPACE,
	sixSteps,
} from "../test-support";
import { startRunAgain } from "./start-run-again";
import { startRunHere } from "./start-run-here";

function setUp(options: Parameters<typeof afterEarlierRun>[0] = {}) {
	const { ports, events } = afterEarlierRun(options);
	const again = startRunAgain({
		openRun: ports.openRun,
		facts: ports.facts,
		records: ports.records,
		here: startRunHere(ports),
		rules: againRules,
	});
	const started = (runId: string) => {
		const [first] = ports.runs.events(runId);
		if (first?.type !== "RunStarted") throw new Error("No RunStarted.");
		return first.payload;
	};
	return { ports, events, again, started };
}

const refusalOf = (work: Promise<unknown>) =>
	work.then(
		() => null,
		(error: unknown) => error,
	);

describe("a run that starts again with the newest flow", () => {
	test("of 6 agent steps where step 5 failed and its node changed is a new run that keeps 4 steps and runs 2", async () => {
		const { ports, events, again, started } = setUp();

		const run = await again(ADA, { runId: EARLIER, spaceId: SPACE });

		expect(run.id).not.toBe(EARLIER);
		const payload = started(run.id);
		expect(Object.keys(payload.kept?.steps ?? {})).toEqual(SIX.slice(0, 4));
		expect(payload.kept).toMatchObject({
			runId: EARLIER,
			endedAt: events.at(-1)?.at,
		});
		expect(payload.kept?.steps.four).toEqual({
			runId: EARLIER,
			stepId: "step-four",
			endedAt: events.find(
				(e) => e.type === "StepEnded" && e.stepId === "step-four",
			)?.at as number,
			outcome: "pass",
			outputs: { outcome: "pass", summary: "four done", visit: 1 },
		});
		expect(payload).toMatchObject({
			flowName: "nightly",
			inputs: { topic: "bikes" },
			trigger: { kind: "manual" },
			startedBy: "person-ada",
		});
		expect(payload).not.toHaveProperty("test");
		const row = ports.runs.rows.get(run.id);
		expect(JSON.parse(row?.flow ?? "{}").nodes[4].prompt).toBe(
			"Do five better",
		);
		expect(row?.baseRef).toBe(COMMIT);
	});

	test("leaves the run before as it ended", async () => {
		const { ports, events, again } = setUp();

		await again(ADA, { runId: EARLIER, spaceId: SPACE });

		expect(await ports.facts.events(EARLIER)).toEqual(events);
		expect(ports.facts.appended.filter((e) => e.runId === EARLIER)).toEqual([]);
		expect((await ports.facts.state(EARLIER)).status).toBe("failed");
	});

	test("keeps no step when a step changed files, and then starts from the branch the run started from", async () => {
		const { ports, again, started } = setUp();
		ports.records.copyStarted("step-two", "b".repeat(40));

		const run = await again(ADA, { runId: EARLIER, spaceId: SPACE });

		expect(started(run.id).kept).toEqual({
			runId: EARLIER,
			endedAt: expect.any(Number),
			steps: {},
		});
		expect(ports.runs.rows.get(run.id)?.baseRef).toBe("main");
	});

	test("gives the new run the inputs of the run before that the newest flow still has", async () => {
		const newest = line(sixSteps().nodes, { inputs: [] });
		const { again, started } = setUp({ newest });

		const run = await again(ADA, { runId: EARLIER, spaceId: SPACE });

		const payload = started(run.id);
		expect(payload.inputs).toEqual({});
		expect(payload.kept?.steps).toEqual({});
	});

	test("starts for each person who may start a run, and for nobody else", async () => {
		const { ports, again } = setUp();

		const asked = await ports.access.whoMay(
			SPACE,
			(actor) => again(actor, { runId: EARLIER, spaceId: SPACE }),
			() => ports.runs.rows.size,
		);

		expect(asked).toEqual({
			stranger: "not-found",
			viewer: "no",
			member: "yes",
			admin: "yes",
			owner: "yes",
			nightShift: "yes",
		});
	});

	test("refuses a run that another device walks, and a run of another Space", async () => {
		const { ports, again } = setUp();
		ports.access.runs.moveAway(EARLIER, "another-device");

		const elsewhere = await refusalOf(
			again(ADA, { runId: EARLIER, spaceId: SPACE }),
		);
		expect(elsewhere).toBeInstanceOf(RunRefusal);
		expect(elsewhere).toMatchObject({
			rule: "walked-elsewhere",
			message: WALKED_ELSEWHERE,
		});
		expect(
			await refusalOf(again(ADA, { runId: EARLIER, spaceId: "space-2" })),
		).toMatchObject({ kind: "not-found" });
		expect(ports.runs.rows.size).toBe(0);
	});

	test("refuses a run that has not ended, a finished run, a test run and a run with no saved flow", async () => {
		const cases = [
			[{ end: null }, NOT_ENDED],
			[{ end: "finished", failed: null }, FINISHED],
			[{ test: true }, NO_TEST_RUN_AGAIN],
			[{ flowName: null }, NO_SAVED_FLOW],
		] as const;
		for (const [options, message] of cases) {
			const { ports, again } = setUp(options);
			expect(
				await refusalOf(again(ADA, { runId: EARLIER, spaceId: SPACE })),
			).toMatchObject({ rule: "not-now", message });
			expect(ports.runs.rows.size).toBe(0);
		}
	});

	test("starts again a run that a person stopped, and one that Night Shift interrupted", async () => {
		for (const end of ["stopped", "interrupted"] as const) {
			const { again, started } = setUp({ end, failed: null });

			const run = await again(ADA, { runId: EARLIER, spaceId: SPACE });

			expect(Object.keys(started(run.id).kept?.steps ?? {})).toEqual(
				SIX.slice(0, 3),
			);
		}
	});
});
