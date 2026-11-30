import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import { noteId } from "../../../contract";
import { DAY, judgePorts, NOW } from "../test-support";
import { judgeRunNotes } from "./judge-run-notes";

const TRIAL = "learnings/trial/flows/nightly/run-1.md";
const KEPT = "learnings/accepted/flows/nightly/run-0.md";
const TOLD = "learnings/accepted/told-ada.md";
const NEW = noteId("Use the new port.");
const OLD = noteId("Use the old port.");
const TWO = noteId("Deploys wait for two people.");
const FLOW = { kind: "flow", flow: "nightly" } as const;
const SINCE = parseInstant("2023-11-10T00:00:00Z");

async function setup() {
	const ports = await judgePorts();
	await ports.put(
		TRIAL,
		`- Use the new port.\n  On trial since 2023-11-10.\n  Replaces the kept note ${OLD}.\n`,
	);
	await ports.put(KEPT, "- Use the old port.\n  Kept by Ada on 2023-11-01.\n");
	await ports.put(
		TOLD,
		"- Deploys wait for two people.\n  Told by Ada on 2023-11-01.\n",
	);
	const run = (id: string, at: number, flowName = "nightly") => {
		ports.runs.runs.set(id, { id, projectId: "p1", flowName, endedAt: at + 1 });
		ports.runs.recent.push({ id, flowName, createdAt: at, endedAt: at + 1 });
	};
	run("end", NOW - 1000);
	const got = async (count: number, note = NEW) => {
		for (let n = 0; n < count; n++) {
			const at = SINCE + n * 1000 + 1;
			run(`got-${n}`, at);
			await ports.logged({
				type: "KnowledgeNotesGiven",
				at,
				runId: `got-${n}`,
				stepId: "s1",
				payload: { notes: [note], leftOut: 0 },
			});
		}
	};
	const wrong = (runId: string, note: string, at = NOW - DAY) =>
		ports.logged({
			type: "KnowledgeNotesJudged",
			at,
			runId,
			sessionId: `${runId}-x`,
			payload: { helped: [], wrong: [note] },
		});
	const judge = (runId = "end") =>
		judgeRunNotes({ ...ports, compare: ports.comparison.compare })({
			spaceId: "s1",
			runId,
		});
	return { ports, run, got, wrong, judge };
}

describe("judgeRunNotes", () => {
	test("a note on trial that 5 runs got and whose runs are not worse is kept, and the note it replaced is retired", async () => {
		const { ports, got, judge } = await setup();
		await got(5);
		const { changes } = await judge();
		expect(ports.folder.read("p1", TRIAL)).toBeUndefined();
		expect(
			ports.folder.read("p1", "learnings/accepted/flows/nightly/run-1.md"),
		).toBe("- Use the new port.\n  Kept by Night Shift on 2023-11-14.\n");
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-0.md"),
		).toEndWith(
			"  Retired by Night Shift on 2023-11-14.\n  Replaced by a newer note.\n",
		);
		expect(changes).toEqual([
			{
				kind: "changed",
				note: NEW,
				change: "kept",
				scope: FLOW,
				file: "learnings/accepted/flows/nightly/run-1.md",
				reason: "not-worse",
			},
			{
				kind: "changed",
				note: OLD,
				change: "retired",
				scope: FLOW,
				file: "learnings/retired/flows/nightly/run-0.md",
				reason: "replaced",
			},
		]);
		expect(ports.runs.noted).toEqual(
			changes.map((use) => ({ runId: "end", use })),
		);
		expect(ports.comparison.asked[0]?.moments).toEqual([
			{ id: NEW, text: "Use the new port.", flow: "nightly", at: SINCE + 1 },
		]);
	});

	test("a note on trial whose runs are worse is retired with the reason, and the kept note continues", async () => {
		const { ports, got, judge } = await setup();
		await got(5);
		ports.comparison.effect = () => ({
			verdict: "worse",
			trends: { finished: "worse", unplanned: "same" },
			changedAt: null,
		});
		const { changes } = await judge();
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-1.md"),
		).toBe(
			"- Use the new port.\n  Retired by Night Shift on 2023-11-14.\n  Runs were worse with it.\n",
		);
		expect(ports.folder.read("p1", KEPT)).toContain("- Use the old port.");
		expect(changes.map(({ change, reason }) => [change, reason])).toEqual([
			["retired", "runs-worse"],
		]);
	});

	test("reports from 2 runs that it is wrong retire a note on trial at once", async () => {
		const { ports, got, wrong, judge } = await setup();
		await got(1);
		await wrong("got-0", NEW);
		expect((await judge()).changes).toEqual([]);
		await wrong("got-0", NEW);
		expect((await judge()).changes).toEqual([]);
		await wrong("other", NEW);
		const { changes } = await judge();
		expect(changes.map(({ change, reason }) => [change, reason])).toEqual([
			["retired", "wrong-reports"],
		]);
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-1.md"),
		).toEndWith("  Steps reported it wrong.\n");
	});

	test("a trial goes on under 5 runs and 14 days, and ends after 14 days with too few runs: the note is kept", async () => {
		const { ports, got, judge } = await setup();
		await got(4);
		expect((await judge()).changes).toEqual([]);
		expect(ports.folder.read("p1", TRIAL)).toBeDefined();
		ports.clock.now = SINCE + 14 * DAY;
		ports.comparison.effect = () => ({
			verdict: "few",
			trends: { finished: "worse", unplanned: "same" },
			changedAt: null,
		});
		const { changes } = await judge();
		expect(changes[0]).toMatchObject({ change: "kept", reason: "few-runs" });
	});

	test("a change of the flow during the trial starts the count again from the change", async () => {
		const { ports, got, run, judge } = await setup();
		await got(5);
		const changedAt = SINCE + 3000;
		ports.comparison.effect = (at) => ({
			verdict: "same",
			trends: { finished: "same", unplanned: "same" },
			changedAt: at < changedAt ? changedAt : null,
		});
		expect((await judge()).changes).toEqual([]);
		expect(ports.comparison.asked.map((asked) => asked.moments[0]?.at)).toEqual(
			[SINCE + 1, SINCE + 3001],
		);
		for (const n of [5, 6, 7]) {
			run(`later-${n}`, SINCE + n * 1000 + 1);
			await ports.logged({
				type: "KnowledgeNotesGiven",
				at: SINCE + n * 1000 + 1,
				runId: `later-${n}`,
				payload: { notes: [NEW], leftOut: 0 },
			});
		}
		expect((await judge()).changes[0]).toMatchObject({ change: "kept" });
	});

	test("a test run, a run of another flow and a run that did not get the note do not count", async () => {
		const { ports, got, run, judge } = await setup();
		await got(3);
		run("weekly-1", SINCE + 10, "weekly");
		run("test-1", SINCE + 20);
		const test = ports.runs.recent.at(-1);
		if (test) test.test = {};
		for (const runId of ["weekly-1", "test-1", "unknown"]) {
			await ports.logged({
				type: "KnowledgeNotesGiven",
				at: SINCE + 30,
				runId,
				payload: { notes: [NEW], leftOut: 0 },
			});
		}
		expect((await judge()).changes).toEqual([]);
		await got(5);
		ports.runs.runs.set("weekly-end", {
			id: "weekly-end",
			projectId: "p1",
			flowName: "weekly",
			endedAt: NOW,
		});
		expect((await judge("weekly-end")).changes).toEqual([]);
	});

	test("a kept note that Night Shift learned and that 2 runs reported wrong in 30 days is retired", async () => {
		const { ports, wrong, judge } = await setup();
		await wrong("a", OLD, NOW - 40 * DAY);
		await wrong("b", OLD);
		expect((await judge()).changes).toEqual([]);
		await wrong("c", OLD);
		const { changes } = await judge();
		expect(changes).toEqual([
			{
				kind: "changed",
				note: OLD,
				change: "retired",
				scope: FLOW,
				file: "learnings/retired/flows/nightly/run-0.md",
				reason: "wrong-reports",
			},
		]);
		expect(ports.folder.read("p1", KEPT)).toBeUndefined();
	});

	test("a note that a person told is never retired: a note asks the person, once", async () => {
		const { ports, wrong, judge } = await setup();
		await wrong("a", TWO);
		await wrong("b", TWO);
		const { changes } = await judge();
		expect(ports.folder.read("p1", TOLD)).toContain("- Deploys wait");
		expect(ports.learned.proposed).toEqual([
			{
				projectId: "p1",
				step: { runId: "end" },
				notes: [
					{
						text: "Steps of 2 runs reported this note wrong.",
						change: { kind: "retires", id: TWO },
						waits: "told-note",
					},
				],
				by: "run",
			},
		]);
		expect(changes).toEqual([
			{
				kind: "changed",
				note: TWO,
				change: "waits",
				scope: { kind: "project" },
				file: TOLD,
				reason: "wrong-reports",
			},
		]);
		await ports.logged({
			type: "KnowledgeNoteChanged",
			at: NOW,
			runId: "end",
			payload: {
				note: TWO,
				change: "waits",
				noteScope: { kind: "project" },
				file: TOLD,
				reason: "wrong-reports",
			},
		});
		expect((await judge()).changes).toEqual([]);
		expect(ports.learned.proposed).toHaveLength(1);
	});

	test("a note that a person restored after a retire of Night Shift stays", async () => {
		const { ports, wrong, judge } = await setup();
		await wrong("a", OLD);
		await wrong("b", OLD);
		await ports.logged({
			type: "KnowledgeNoteChanged",
			at: NOW - 2 * DAY,
			runId: "a",
			payload: {
				note: OLD,
				change: "retired",
				noteScope: FLOW,
				file: "learnings/retired/flows/nightly/run-0.md",
				reason: "wrong-reports",
			},
		});
		expect((await judge()).changes).toEqual([]);
		expect(ports.folder.read("p1", KEPT)).toContain("- Use the old port.");
	});

	test("judges nothing in the modes ask and off, and for a test run", async () => {
		const { ports, got, judge } = await setup();
		await got(5);
		for (const mode of ["ask", "off"] as const) {
			ports.learned.modes.set("p1", mode);
			expect((await judge()).changes).toEqual([]);
		}
		ports.learned.modes.set("p1", "auto");
		ports.runs.runs.set("test-end", {
			id: "test-end",
			projectId: "p1",
			flowName: "nightly",
			endedAt: NOW,
			test: {},
		});
		expect((await judge("test-end")).changes).toEqual([]);
		expect(ports.folder.read("p1", TRIAL)).toBeDefined();
	});
});
