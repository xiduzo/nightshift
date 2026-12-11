import { beforeEach, describe, expect, test } from "bun:test";
import { runFacts } from "@nightshift/db/schema";
import { eq } from "drizzle-orm";
import type { LoggedEvent } from "../../../../log";
import { type EventSpec, FAR, HERE, recoveryGround } from "../../test-support";
import { drizzleOpenWork } from "./drizzle-open-work";

type Where = "here" | "elsewhere" | "arriving";

const STARTED: readonly EventSpec[] = [
	{
		type: "RunStarted",
		payload: { projectId: "project-1", flowName: null, title: "t", start: "a" },
	},
	{
		type: "StepStarted",
		stepId: "s1",
		payload: {
			nodeId: "a",
			nodeType: "agent",
			visit: 1,
			transcriptPath: "/t/s1",
			logPath: null,
			scope: null,
		},
	},
];

const ENDED: readonly EventSpec[] = [
	STARTED[0] as EventSpec,
	{
		type: "RunEnded",
		payload: { status: "finished", reason: null, endReason: "finished" },
	},
];

const types = (events: readonly LoggedEvent[] | undefined) =>
	(events ?? []).map((e) => e.type);

const make = async () => {
	const ground = await recoveryGround();
	return {
		openWork: drizzleOpenWork(ground.deps),
		async add(runId: string, events: readonly EventSpec[], where: Where) {
			await ground.addRun(runId, events, {
				walkerId: where === "elsewhere" ? FAR : HERE,
				writer: where === "here" ? HERE : FAR,
			});
			if (where === "arriving") await ground.moveHere(runId);
		},
		letGone: () => ground.letGone,
		events: (runId: string) => ground.deps.log.events(runId),
		state: (runId: string) => ground.deps.log.state(runId),
		async factsOfAnOlderVersion(runId: string) {
			await ground.deps.db
				.update(runFacts)
				.set({ version: 1, openParts: null })
				.where(eq(runFacts.runId, runId));
		},
		async factsNotWritten(runId: string) {
			await ground.deps.db.delete(runFacts).where(eq(runFacts.runId, runId));
		},
	};
};

describe("OpenWork over drizzle", () => {
	let under: Awaited<ReturnType<typeof make>>;
	beforeEach(async () => {
		under = await make();
	});

	test("pruning the checkpoints settles when there is nothing to prune", async () => {
		await under.openWork.pruneCheckpoints();
		expect(await under.openWork.openHere()).toEqual(new Map());
	});

	test("openHere gives the lifecycle events of the open runs this computer walks, by run", async () => {
		await under.add(
			"run-1",
			[
				...STARTED,
				{
					type: "RunWarned",
					payload: { kind: "cost-unknown", message: "Unknown cost" },
				},
			],
			"here",
		);
		const byRun = await under.openWork.openHere();
		expect([...byRun.keys()]).toEqual(["run-1"]);
		expect(types(byRun.get("run-1"))).toEqual(["RunStarted", "StepStarted"]);
	});

	test("a run another Device walks is left out", async () => {
		await under.add("run-1", STARTED, "here");
		await under.add("run-far", STARTED, "elsewhere");
		expect([...(await under.openWork.openHere()).keys()]).toEqual(["run-1"]);
	});

	test("a run that moved here and has not arrived is left out", async () => {
		await under.add("run-1", STARTED, "here");
		await under.add("run-moving", STARTED, "arriving");
		expect([...(await under.openWork.openHere()).keys()]).toEqual(["run-1"]);
	});

	test("a run that ended with nothing open is left out", async () => {
		await under.add("run-1", STARTED, "here");
		await under.add("run-ended", ENDED, "here");
		expect([...(await under.openWork.openHere()).keys()]).toEqual(["run-1"]);
	});

	test("a run that ended with a step still open is in", async () => {
		await under.add("run-1", [...STARTED, ENDED[1] as EventSpec], "here");
		expect(types((await under.openWork.openHere()).get("run-1"))).toEqual([
			"RunStarted",
			"StepStarted",
			"RunEnded",
		]);
	});

	test("a run that ended with a session still open is in", async () => {
		await under.add(
			"run-1",
			[
				ENDED[0] as EventSpec,
				{
					type: "SessionStarted",
					sessionId: "session-1",
					payload: {
						prompt: "Go",
						resumeSessionId: null,
						harness: "claude-code",
					},
				},
				ENDED[1] as EventSpec,
			],
			"here",
		);
		expect([...(await under.openWork.openHere()).keys()]).toEqual(["run-1"]);
	});

	test("on the first start after an update, a run with facts of an older version or none is in", async () => {
		await under.add("run-old", ENDED, "here");
		await under.add("run-none", ENDED, "here");
		await under.add("run-current", ENDED, "here");
		await under.factsOfAnOlderVersion("run-old");
		await under.factsNotWritten("run-none");
		expect([...(await under.openWork.openHere()).keys()]).toEqual([
			"run-old",
			"run-none",
		]);
	});

	test("close ends the open step and the run as interrupted, with the reason", async () => {
		await under.add("run-1", STARTED, "here");
		await under.openWork.close("run-1", {
			kind: "interrupted",
			reason: "Night Shift stopped while this run ran.",
		});
		const events = await under.events("run-1");
		expect(types(events)).toEqual([
			"RunStarted",
			"StepStarted",
			"StepEnded",
			"RunEnded",
		]);
		expect(events[2]).toMatchObject({
			stepId: "s1",
			payload: {
				outcome: "interrupted",
				error: "Night Shift stopped while this ran.",
			},
		});
		expect(events[3]?.payload).toMatchObject({
			status: "interrupted",
			reason: "Night Shift stopped while this run ran.",
		});
	});

	test("close of a run with nothing open appends nothing", async () => {
		await under.add("run-1", ENDED, "here");
		await under.openWork.close("run-1", {
			kind: "interrupted",
			reason: "Night Shift stopped while this run ran.",
		});
		expect(types(await under.events("run-1"))).toEqual([
			"RunStarted",
			"RunEnded",
		]);
	});

	test("notContinued gives an interrupted run its reason, as the same end of the run", async () => {
		await under.add("run-1", STARTED, "here");
		await under.openWork.close("run-1", {
			kind: "interrupted",
			reason: "Night Shift stopped while this run ran.",
		});
		await under.openWork.notContinued(
			"run-1",
			"Night Shift stopped while this run ran. It did not continue on its own: its stop time has passed.",
		);
		const events = await under.events("run-1");
		expect(events.at(-1)).toMatchObject({
			type: "RunEnded",
			payload: {
				status: "interrupted",
				reason:
					"Night Shift stopped while this run ran. It did not continue on its own: its stop time has passed.",
				endReason: "_OTHER",
				again: true,
			},
		});
		const state = await under.state("run-1");
		expect(state.status).toBe("interrupted");
		expect(state.ends).toHaveLength(1);
	});

	test("notContinued of a run that is not interrupted appends nothing", async () => {
		await under.add("run-1", STARTED, "here");
		await under.add("run-ended", ENDED, "here");
		await under.openWork.notContinued("run-1", "It did not continue.");
		await under.openWork.notContinued("run-ended", "It did not continue.");
		expect(types(await under.events("run-1"))).toEqual([
			"RunStarted",
			"StepStarted",
		]);
		expect(types(await under.events("run-ended"))).toEqual([
			"RunStarted",
			"RunEnded",
		]);
	});

	test("letGo lets go of what the run holds", async () => {
		await under.add("run-1", STARTED, "here");
		await under.openWork.letGo("run-1");
		expect(under.letGone()).toEqual(["run-1"]);
	});
});
