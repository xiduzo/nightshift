import { describe, expect, spyOn, test } from "bun:test";
import { noteId } from "../../../contract";
import { DAY, judgePorts, NOW, PROJECT_FLOWS } from "../test-support";
import { correctNotes } from "./correct-notes";

const FLOW = { kind: "flow", flow: "nightly" } as const;
const LEFT_OUT =
	"  Retired by Night Shift on 2023-11-10.\n  No step got it for 30 days.\n";
const BY_ADA = "  Kept by Ada on 2023-11-01.\n";
const BY_RULE = "  Kept by Night Shift on 2023-11-09.\n";

const GEN =
	"Run `make gen` before the tests, because the API types are generated.";
const GEN_AGAIN =
	"Run `make gen` before the tests because the API types are generated first.";
const BATCH =
	"The batch endpoints are in AssignmentRestService, not in CaseRestService.";
const RERUN =
	"When PR checks are still pending after an hour, rerun the failed jobs.";
const STATUS = "The build is currently red on main.";

const retired = (name: string) => `learnings/retired/flows/nightly/${name}.md`;
const kept = (name: string) => `learnings/accepted/flows/nightly/${name}.md`;
const trial = (name: string) => `learnings/trial/flows/nightly/${name}.md`;

async function setup() {
	const ports = await judgePorts();
	ports.flows.sources.set("p1", PROJECT_FLOWS);
	ports.runs.runs.set("end", {
		id: "end",
		projectId: "p1",
		flowName: "nightly",
		endedAt: NOW,
	});
	const correct = () =>
		correctNotes({ ...ports, uses: ports.kept.noteUses })({
			spaceId: "s1",
			runId: "end",
		});
	const given = (daysAgo: number, notes: string[], runId = `run-${daysAgo}`) =>
		ports.logged({
			type: "KnowledgeNotesGiven",
			at: NOW - daysAgo * DAY,
			runId,
			stepId: "s1",
			payload: { notes, leftOut: 0, flow: "nightly", node: "check" },
		});
	const helped = (daysAgo: number, notes: string[], runId = `run-${daysAgo}`) =>
		ports.logged({
			type: "KnowledgeNotesJudged",
			at: NOW - daysAgo * DAY,
			runId,
			stepId: "s1",
			sessionId: "x",
			payload: { helped: notes, wrong: [], flow: "nightly", node: "check" },
		});
	const changes = () =>
		ports.runs.noted.flatMap(({ use }) =>
			use.kind === "changed"
				? [[use.note, use.change, use.reason, use.file]]
				: [],
		);
	return { ports, correct, given, helped, changes };
}

describe("correctNotes", () => {
	test("restores a note that a person kept as kept, with a backup, the counts and one line in the log", async () => {
		const { ports, correct, changes } = await setup();
		await ports.put(retired("run-1"), `- ${GEN}\n${BY_ADA}${LEFT_OUT}`);
		await ports.put(kept("run-2"), `- ${BATCH}\n${BY_ADA}`);
		const done = await correct();
		expect(done).toMatchObject({
			before: { accepted: 1, trial: 0, retired: 1 },
			after: { accepted: 2, trial: 0, retired: 0 },
			restoredKept: 1,
			restoredOnTrial: 0,
			foldedLive: 0,
			foldedRetired: 0,
		});
		expect(ports.folder.read("p1", kept("run-1"))).toBe(`- ${GEN}\n${BY_ADA}`);
		expect(ports.folder.read("p1", retired("run-1"))).toBeUndefined();
		expect(
			ports.folder.backups.get(done?.backup ?? "")?.get(retired("run-1")),
		).toBe(`- ${GEN}\n${BY_ADA}${LEFT_OUT}`);
		expect(changes()).toEqual([
			[noteId(GEN), "restored", "rule-corrected", kept("run-1")],
		]);
		expect(ports.runs.noted.at(-1)).toEqual({
			runId: "end",
			use: {
				kind: "tidied",
				first: false,
				retired: 0,
				tried: 0,
				waits: 0,
				restored: 1,
				folded: 0,
			},
		});
		expect(ports.sync.holds).toEqual(["hold p1", "done p1"]);
	});

	test("puts a note that Night Shift kept on trial again, from the day its trial started", async () => {
		const { ports, correct, changes } = await setup();
		await ports.put(retired("run-1"), `- ${GEN}\n${BY_RULE}${LEFT_OUT}`);
		await ports.logged({
			type: "KnowledgeNoteChanged",
			at: NOW - 12 * DAY,
			runId: "run-1",
			payload: {
				note: noteId(GEN),
				change: "trial-started",
				noteScope: FLOW,
				file: trial("run-1"),
			},
		});
		expect(await correct()).toMatchObject({
			after: { accepted: 0, trial: 1, retired: 0 },
			restoredKept: 0,
			restoredOnTrial: 1,
		});
		expect(ports.folder.read("p1", trial("run-1"))).toBe(
			`- ${GEN}\n  On trial since 2023-11-02.\n`,
		);
		expect(ports.folder.read("p1", kept("run-1"))).toBeUndefined();
		expect(changes()).toEqual([
			[noteId(GEN), "restored", "rule-corrected", trial("run-1")],
		]);
	});

	test("leaves a note retired that the rule of 30 days also retires", async () => {
		const { ports, correct, given } = await setup();
		await ports.put(
			retired("run-1"),
			`- ${GEN}\n  Kept by Ada on 2023-09-01.\n${LEFT_OUT}`,
		);
		await ports.put(
			retired("run-2"),
			`- ${BATCH}\n  Kept by Ada on 2023-09-01.\n${LEFT_OUT}`,
		);
		for (const note of [GEN, BATCH]) {
			await ports.logged({
				type: "KnowledgeNoteChanged",
				at: NOW - 4 * DAY,
				runId: "tidy",
				payload: {
					note: noteId(note),
					change: "retired",
					noteScope: FLOW,
					file: retired("run-1"),
					reason: "left-out",
				},
			});
		}
		await given(50, [noteId("Another.")]);
		await given(20, [noteId(BATCH)]);
		await given(5, [noteId("Another.")]);
		expect(await correct()).toMatchObject({
			restoredKept: 1,
			left: { rightlyRetired: 1 },
		});
		expect(ports.folder.read("p1", retired("run-1"))).toContain(GEN);
		expect(ports.folder.read("p1", kept("run-2"))).toContain(BATCH);
	});

	test("leaves a note retired whose flow is gone, that is no lasting rule, or that says what a note retired for a cause says", async () => {
		const { ports, correct } = await setup();
		await ports.put(
			"learnings/retired/flows/gone/run-1.md",
			`- ${BATCH}\n${BY_ADA}${LEFT_OUT}`,
		);
		await ports.put(retired("run-2"), `- ${STATUS}\n${BY_ADA}${LEFT_OUT}`);
		await ports.put(retired("run-3"), `- ${GEN_AGAIN}\n${BY_ADA}${LEFT_OUT}`);
		await ports.put(
			retired("run-4"),
			`- ${GEN}\n  Retired by Night Shift on 2023-11-10.\n  Steps reported it wrong.\n`,
		);
		await ports.put(
			retired("run-5"),
			`- ${RERUN}\n  Retired by Ada on 2023-11-10.\n`,
		);
		const done = await correct();
		expect(done).toMatchObject({
			before: { accepted: 0, trial: 0, retired: 5 },
			after: { accepted: 0, trial: 0, retired: 5 },
			restoredKept: 0,
			left: { scopeGone: 1, notLasting: 1, retiredForCause: 1 },
			backup: null,
		});
		expect(ports.folder.backups.size).toBe(0);
	});

	test("restores a note that is no lasting rule when a step said that it helped", async () => {
		const { ports, correct, given, helped, changes } = await setup();
		await ports.put(retired("run-1"), `- ${STATUS}\n${BY_RULE}${LEFT_OUT}`);
		await given(6, [noteId(STATUS)]);
		await helped(6, [noteId(STATUS)]);
		expect(await correct()).toMatchObject({
			after: { accepted: 0, trial: 1, retired: 0 },
			restoredOnTrial: 1,
			left: { notLasting: 0 },
		});
		expect(changes()).toEqual([
			[noteId(STATUS), "restored", "rule-corrected", trial("run-1")],
		]);
	});

	test("of retired notes that say the same, restores the one with the most helped marks and says why the other stays", async () => {
		const { ports, correct, given, helped, changes } = await setup();
		await ports.put(retired("run-1"), `- ${GEN}\n${BY_ADA}${LEFT_OUT}`);
		await ports.put(
			retired("run-2"),
			`- ${GEN_AGAIN}\n  Kept by Ada on 2023-11-05.\n${LEFT_OUT}- ${BATCH}\n${BY_ADA}${LEFT_OUT}`,
		);
		await given(6, [noteId(GEN)]);
		await helped(6, [noteId(GEN)]);
		expect(await correct()).toMatchObject({
			after: { accepted: 2, trial: 0, retired: 1 },
			restoredKept: 2,
			foldedRetired: 1,
		});
		expect(ports.folder.read("p1", kept("run-1"))).toContain(GEN);
		expect(ports.folder.read("p1", retired("run-2"))).toBe(
			`- ${GEN_AGAIN}\n  Kept by Ada on 2023-11-05.\n  Retired by Night Shift on 2023-11-14.\n  Another note says the same.\n`,
		);
		expect(changes()).toContainEqual([
			noteId(GEN_AGAIN),
			"retired",
			"same-note",
			retired("run-2"),
		]);
	});

	test("a live note stays before a retired one that says the same, and extra live copies are retired", async () => {
		const { ports, correct, changes } = await setup();
		await ports.put(kept("run-1"), `- ${GEN}\n${BY_ADA}`);
		await ports.put(
			trial("run-2"),
			`- ${GEN_AGAIN}\n  On trial since 2023-11-10.\n`,
		);
		await ports.put(retired("run-3"), `- ${GEN}\n${BY_ADA}${LEFT_OUT}`);
		await ports.put(
			"learnings/accepted/flows/nightly/told-ada.md",
			`- ${BATCH}\n  Told by Ada on 2023-11-01.\n`,
		);
		await ports.put(kept("run-4"), `- ${BATCH}\n${BY_ADA}`);
		expect(await correct()).toMatchObject({
			before: { accepted: 3, trial: 1, retired: 1 },
			after: { accepted: 2, trial: 0, retired: 3 },
			restoredKept: 0,
			foldedLive: 2,
			foldedRetired: 1,
		});
		expect(ports.folder.read("p1", kept("run-1"))).toContain(GEN);
		expect(ports.folder.read("p1", retired("run-2"))).toEndWith(
			"  Another note says the same.\n",
		);
		expect(
			ports.folder.read("p1", "learnings/accepted/flows/nightly/told-ada.md"),
		).toContain(BATCH);
		expect(ports.folder.read("p1", kept("run-4"))).toBeUndefined();
		expect(changes().map(([, change, reason]) => [change, reason])).toEqual([
			["retired", "same-note"],
			["retired", "same-note"],
			["retired", "same-note"],
		]);
	});

	test("a note that its own file has more than once is there once after, live or restored", async () => {
		const { ports, correct } = await setup();
		await ports.put(kept("run-1"), `- ${GEN}\n${BY_ADA}- ${GEN}\n${BY_ADA}`);
		await ports.put(
			retired("run-2"),
			`- ${BATCH}\n${BY_ADA}${LEFT_OUT}- ${BATCH}\n${BY_ADA}${LEFT_OUT}`,
		);
		const done = await correct();
		expect(done).toMatchObject({
			before: { accepted: 2, trial: 0, retired: 2 },
			after: { accepted: 2, trial: 0, retired: 0 },
			restoredKept: 1,
			exactCopies: 2,
		});
		expect(ports.folder.read("p1", kept("run-1"))).toBe(`- ${GEN}\n${BY_ADA}`);
		expect(ports.folder.read("p1", kept("run-2"))).toBe(
			`- ${BATCH}\n${BY_ADA}`,
		);
		expect(ports.folder.backups.get(done?.backup ?? "")?.size).toBe(2);
	});

	test("runs once for a project: a second run changes nothing and logs nothing", async () => {
		const { ports, correct } = await setup();
		await ports.put(retired("run-1"), `- ${GEN}\n${BY_ADA}${LEFT_OUT}`);
		expect(await correct()).toMatchObject({ restoredKept: 1 });
		const [tidied] = ports.runs.noted.slice(-1);
		if (tidied?.use.kind !== "tidied") throw new Error("no tidied event");
		const { kind: _kind, ...payload } = tidied.use;
		await ports.logged({ type: "KnowledgeTidied", at: NOW, payload });
		await ports.put(retired("run-2"), `- ${BATCH}\n${BY_ADA}${LEFT_OUT}`);
		const noted = ports.runs.noted.length;
		const reads = spyOn(ports.log, "facts");
		expect(await correct()).toBeNull();
		expect(reads.mock.calls.map(([, { kinds }]) => kinds)).toEqual([
			["tidied"],
		]);
		expect(ports.folder.read("p1", retired("run-2"))).toContain(BATCH);
		expect(ports.runs.noted).toHaveLength(noted);
		expect(ports.folder.backups.size).toBe(1);
	});

	test("with nothing to correct it still marks the project as done", async () => {
		const { ports, correct } = await setup();
		await ports.put(kept("run-1"), `- ${GEN}\n${BY_ADA}`);
		expect(await correct()).toMatchObject({
			restoredKept: 0,
			foldedLive: 0,
			backup: null,
		});
		expect(ports.runs.noted.map(({ use }) => use)).toEqual([
			{
				kind: "tidied",
				first: false,
				retired: 0,
				tried: 0,
				waits: 0,
				restored: 0,
				folded: 0,
			},
		]);
	});

	test("corrects nothing in the mode ask, on a computer that does not keep the Space, or after a test run", async () => {
		const { ports, correct } = await setup();
		await ports.put(retired("run-1"), `- ${GEN}\n${BY_ADA}${LEFT_OUT}`);
		ports.learned.modes.set("p1", "ask");
		expect(await correct()).toBeNull();
		ports.learned.modes.set("p1", "auto");
		ports.keeper.here = false;
		expect(await correct()).toBeNull();
		ports.keeper.here = true;
		ports.runs.runs.set("end", {
			id: "end",
			projectId: "p1",
			flowName: "nightly",
			endedAt: NOW,
			test: {},
		});
		expect(await correct()).toBeNull();
		expect(ports.folder.read("p1", retired("run-1"))).toContain(GEN);
		expect(ports.runs.noted).toEqual([]);
	});
});
