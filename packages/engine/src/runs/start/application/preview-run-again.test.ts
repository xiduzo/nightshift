import { describe, expect, test } from "bun:test";
import { Refusal } from "@nightshift/refusal";
import { WALKED_ELSEWHERE } from "../../../run-status";
import { FINISHED, NOT_THE_SAME_INPUTS } from "../domain/kept-steps";
import {
	ADA,
	afterEarlierRun,
	againRules,
	agent,
	EARLIER,
	line,
	request,
	SPACE,
	sixSteps,
} from "../test-support";
import { previewRunAgain } from "./preview-run-again";

function setUp(options: Parameters<typeof afterEarlierRun>[0] = {}) {
	const { ports } = afterEarlierRun(options);
	const preview = previewRunAgain({
		openRun: ports.openRun,
		facts: ports.facts,
		projects: ports.projects,
		planner: ports.planner,
		records: ports.records,
		newRunId: ports.newRunId,
		rules: { ...againRules, resolveInputs: ports.rules.resolveInputs },
	});
	return { ports, preview };
}

const refusalOf = (work: Promise<unknown>) =>
	work.then(
		() => null,
		(error: unknown) => error,
	);

describe("what a run keeps when it starts again", () => {
	test("is how many steps, and the name of the node where the run goes on, and no run starts", async () => {
		const { ports, preview } = setUp();

		expect(await preview(ADA, { runId: EARLIER, spaceId: SPACE })).toEqual({
			kept: 4,
			resumesAt: ["Step five"],
			why: '"Step five" is not the same in the newest flow.',
		});
		expect(ports.turns.taken).toEqual([]);
		expect(ports.runs.rows.size).toBe(0);
		expect(ports.facts.appended).toEqual([]);
	});

	test("is no step, with the reason, when the newest flow gives the run other inputs", async () => {
		const newest = line(sixSteps().nodes, { inputs: [] });
		const { preview } = setUp({ newest });

		expect(await preview(ADA, { runId: EARLIER, spaceId: SPACE })).toEqual({
			kept: 0,
			resumesAt: ["Step one"],
			why: NOT_THE_SAME_INPUTS,
		});
	});

	test("is no step when the first step can change the files of the project", async () => {
		const flow = line([agent("one"), request("two"), request("five")]);
		const { preview } = setUp({ flow, newest: flow });

		expect(await preview(ADA, { runId: EARLIER, spaceId: SPACE })).toEqual({
			kept: 0,
			resumesAt: ["Step one"],
			why: '"Step one" can change the files of the project, so it runs again.',
		});
	});

	test("is for each person who may start a run, and for nobody else", async () => {
		const { ports, preview } = setUp();

		expect(
			await ports.access.whoMay(SPACE, (actor) =>
				preview(actor, { runId: EARLIER, spaceId: SPACE }),
			),
		).toEqual({
			stranger: "not-found",
			viewer: "no",
			member: "yes",
			admin: "yes",
			owner: "yes",
			nightShift: "yes",
		});
	});

	test("refuses a run that another device walks, a finished run, and a flow that is gone", async () => {
		const elsewhere = setUp();
		elsewhere.ports.access.runs.moveAway(EARLIER, "another-device");
		expect(
			await refusalOf(
				elsewhere.preview(ADA, { runId: EARLIER, spaceId: SPACE }),
			),
		).toMatchObject({ rule: "walked-elsewhere", message: WALKED_ELSEWHERE });

		const finished = setUp({ end: "finished", failed: null });
		expect(
			await refusalOf(
				finished.preview(ADA, { runId: EARLIER, spaceId: SPACE }),
			),
		).toMatchObject({ rule: "not-now", message: FINISHED });

		const gone = setUp();
		const missing = new Refusal(
			"not-found",
			'The flow "nightly" does not exist.',
		);
		gone.ports.planner.planWith(async () => {
			throw missing;
		});
		expect(
			await refusalOf(gone.preview(ADA, { runId: EARLIER, spaceId: SPACE })),
		).toBe(missing);
	});
});
