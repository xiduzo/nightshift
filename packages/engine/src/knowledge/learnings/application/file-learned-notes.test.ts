import { describe, expect, test } from "bun:test";
import type {
	LearningMode,
	LearningScope,
	ProposedNote,
} from "@nightshift/flows";
import { noteId } from "../../../contract";
import { inMemoryLearningsPorts } from "../adapters/out/in-memory-neighbours";
import { fileLearnedNotes } from "./file-learned-notes";
import { proposeLearnings } from "./propose-learnings";

const FLOW = { kind: "flow", flow: "nightly" } as const;
const NODE = { kind: "node", flow: "nightly", node: "review/fix" } as const;
const TRIAL = "learnings/trial/flows/nightly/run-1.md";
const WAITS = "learnings/proposed/run-1.md";
const OLD = noteId("Use the old port.");
const TOLD = noteId("Deploys wait for two people.");

async function setup(mode: LearningMode = "auto") {
	const ports = inMemoryLearningsPorts();
	await (await ports.documents.open("p1")).setLearningMode(mode);
	await ports.sync.publish(
		"p1",
		"learnings/accepted/flows/nightly/run-0.md",
		"- Use the old port.\n  Kept by Ada on 2023-11-01.\n",
		1,
		"here",
	);
	await ports.sync.publish(
		"p1",
		"learnings/accepted/flows/nightly/told-ada.md",
		"- Deploys wait for two people.\n  Told by Ada on 2023-11-01.\n",
		1,
		"here",
	);
	const file = (notes: ProposedNote[], readOutside = false) =>
		fileLearnedNotes({
			...ports,
			mode: async ({ projectId }) =>
				(await ports.documents.open(projectId)).learningMode(),
			propose: proposeLearnings(ports),
		})({
			projectId: "p1",
			step: { runId: "run-1" },
			notes,
			by: "run",
			readOutside,
		});
	return { ports, file };
}

describe("fileLearnedNotes", () => {
	test("in the mode auto, a note of a flow goes on trial at its scope, with the day", async () => {
		const { ports, file } = await setup();
		const note = { text: "Run make first.", scope: FLOW };
		expect(await file([note])).toEqual({
			trial: [note],
			proposed: [],
			changes: [
				{
					kind: "changed",
					note: noteId("Run make first."),
					change: "trial-started",
					scope: FLOW,
					file: TRIAL,
				},
			],
		});
		expect(ports.folder.read("p1", TRIAL)).toBe(
			"# Learnings of run run-1\n\nWhat Night Shift learned from run run-1.\n\n- Run make first.\n  On trial since 2023-11-14.\n",
		);
		expect(ports.folder.read("p1", WAITS)).toBeUndefined();
	});

	test("a note that holds the status of one day is not filed in any mode, and the change says why", async () => {
		for (const mode of ["auto", "ask"] as const) {
			const { ports, file } = await setup(mode);
			const filed = await file([
				{ text: "PR 8213 was merged today.", scope: FLOW },
				{ text: "Done.", scope: FLOW },
				{ text: "Run make first.", scope: FLOW },
			]);
			expect([...filed.trial, ...filed.proposed]).toEqual([
				{ text: "Run make first.", scope: FLOW },
			]);
			expect(filed.changes.filter((use) => use.kind === "changed")).toEqual([
				{
					kind: "changed",
					note: noteId("PR 8213 was merged today."),
					change: "refused",
					scope: FLOW,
					file: "",
					reason: "one-day",
				},
				{
					kind: "changed",
					note: noteId("Done."),
					change: "refused",
					scope: FLOW,
					file: "",
					reason: "too-short",
				},
				...(mode === "auto"
					? [
							{
								kind: "changed" as const,
								note: noteId("Run make first."),
								change: "trial-started" as const,
								scope: FLOW,
								file: TRIAL,
							},
						]
					: []),
			]);
			const written = [...ports.folder.files.values()]
				.map((bytes) => new TextDecoder().decode(bytes))
				.join("\n");
			expect(written).toContain("Run make first.");
			expect(written).not.toContain("merged today");
		}
	});

	test("a note of a node goes on trial in the folder of that node, and the same words go once", async () => {
		const { ports, file } = await setup();
		const note = { text: "The fix needs the VPN.", scope: NODE };
		await file([note]);
		expect((await file([note])).trial).toEqual([]);
		expect(
			ports.folder.read(
				"p1",
				"learnings/trial/flows/nightly/nodes/review/fix/run-1.md",
			),
		).toEndWith("\n\n- The fix needs the VPN.\n  On trial since 2023-11-14.\n");
	});

	test("a note that replaces a learned note goes on trial and names that note", async () => {
		const { ports, file } = await setup();
		const change = { kind: "replaces", id: OLD } as const;
		await file([{ text: "Use the new port.", scope: FLOW, change }]);
		expect(ports.folder.read("p1", TRIAL)).toEndWith(
			`- Use the new port.\n  On trial since 2023-11-14.\n  Replaces the kept note ${OLD}.\n`,
		);
	});

	test("the exceptions wait for a person, each with its reason", async () => {
		const { ports, file } = await setup();
		const filed = await file([
			{ text: "For all flows.", scope: { kind: "project" } },
			{
				text: "Two people, or the owner.",
				scope: FLOW,
				change: { kind: "replaces", id: TOLD },
			},
			{ text: "It is gone.", change: { kind: "retires", id: noteId("Gone.") } },
			{
				text: "Replaces a note that is gone.",
				scope: FLOW,
				change: { kind: "replaces", id: noteId("Gone.") },
			},
		]);
		expect(filed.trial).toEqual([]);
		expect(filed.proposed.map((note) => note.waits)).toEqual([
			"project-scope",
			"told-note",
			"retires",
			undefined,
		]);
		expect(ports.folder.read("p1", TRIAL)).toBeUndefined();
		const waits = ports.folder.read("p1", WAITS) ?? "";
		expect(waits).toContain(
			"- For all flows.\n  Waits for a person: it is for the full project.\n",
		);
		expect(waits).toContain(
			`  Replaces the kept note ${TOLD}.\n  Waits for a person: it changes a note that a person told.\n`,
		);
		expect(waits).toContain(
			`  Retires the kept note ${noteId("Gone.")}.\n  Waits for a person: it retires a kept note.\n`,
		);
	});

	test("a run that read text from outside puts no note on trial", async () => {
		const { ports, file } = await setup();
		const filed = await file([{ text: "Run make first.", scope: FLOW }], true);
		expect(filed.trial).toEqual([]);
		expect(ports.folder.read("p1", TRIAL)).toBeUndefined();
		expect(ports.folder.read("p1", WAITS)).toEndWith(
			"- Run make first.\n  For the flow nightly.\n  Waits for a person: the run read text from outside.\n",
		);
	});

	test("in the mode ask, every note waits as before, with no reason", async () => {
		const { ports, file } = await setup("ask");
		const note = { text: "Run make first.", scope: FLOW };
		expect(await file([note])).toEqual({
			trial: [],
			proposed: [note],
			changes: [],
		});
		expect(ports.folder.read("p1", TRIAL)).toBeUndefined();
		expect(ports.folder.read("p1", WAITS)).toEndWith(
			"- Run make first.\n  For the flow nightly.\n",
		);
	});

	test("in the mode off, nothing learns: no note is filed", async () => {
		const { ports, file } = await setup("off");
		expect(await file([{ text: "Run make first.", scope: FLOW }])).toEqual({
			trial: [],
			proposed: [],
			changes: [],
		});
		expect(ports.folder.files.size).toBe(0);
	});

	test("a retire of a note that Night Shift learned is one report that it is wrong, and no note waits", async () => {
		const { ports, file } = await setup();
		const filed = await file([
			{ text: "It is wrong.", change: { kind: "retires", id: OLD } },
		]);
		expect(filed).toEqual({
			trial: [],
			proposed: [],
			changes: [{ kind: "judged", helped: [], wrong: [OLD] }],
		});
		expect(ports.folder.files.size).toBe(0);
	});

	test("a note with the words of a kept note is seen again, for a note of a run too and with no search by meaning", async () => {
		const { ports, file } = await setup();
		expect(
			await file([
				{ text: "The old port is the one to use.", scope: FLOW },
				{ text: "Do not use the old port.", scope: FLOW },
			]),
		).toEqual({
			trial: [{ text: "Do not use the old port.", scope: FLOW }],
			proposed: [],
			changes: [
				{
					kind: "changed",
					note: OLD,
					change: "seen-again",
					scope: FLOW,
					file: "learnings/accepted/flows/nightly/run-0.md",
				},
				{
					kind: "changed",
					note: noteId("Do not use the old port."),
					change: "trial-started",
					scope: FLOW,
					file: TRIAL,
				},
			],
		});
		expect(ports.folder.read("p1", TRIAL)).not.toContain("the one to use");
	});

	test("a report that says one thing twice files it once", async () => {
		const { ports, file } = await setup();
		const filed = await file([
			{ text: "Run make before the tests.", scope: FLOW },
			{ text: "Before the tests, run make.", scope: FLOW },
			{ text: "Run make before the tests.", scope: FLOW },
		]);
		expect(filed.trial).toEqual([
			{ text: "Run make before the tests.", scope: FLOW },
		]);
		expect(ports.folder.read("p1", TRIAL)?.match(/make/g)).toHaveLength(1);
	});

	test("a note with the words of a note that was retired for a cause does not come back, and one that was retired for no use does", async () => {
		const { ports, file } = await setup();
		await ports.sync.publish(
			"p1",
			"learnings/retired/flows/nightly/run-3.md",
			"- Deploy from the release branch only.\n  Retired by Night Shift on 2023-11-02.\n  Steps reported it wrong.\n- Rotate the logs before a restart.\n  Retired by Night Shift on 2023-11-02.\n  No step got it for 30 days.\n",
			1,
			"here",
		);
		const back = { text: "Before a restart, rotate the logs.", scope: FLOW };
		expect(
			await file([
				{ text: "Only deploy from the release branch.", scope: FLOW },
				back,
			]),
		).toEqual({
			trial: [back],
			proposed: [],
			changes: [
				{
					kind: "changed",
					note: noteId("Only deploy from the release branch."),
					change: "refused",
					scope: FLOW,
					file: "learnings/retired/flows/nightly/run-3.md",
					reason: "retired-before",
				},
				{
					kind: "changed",
					note: noteId(back.text),
					change: "trial-started",
					scope: FLOW,
					file: TRIAL,
				},
			],
		});
	});

	test("a note of a step report that is close to a kept note in its scope is not added: it is seen again", async () => {
		const { ports } = await setup();
		const asked: string[][] = [];
		const report = (text: string, scope: LearningScope) =>
			fileLearnedNotes({
				...ports,
				mode: async () => "auto",
				propose: proposeLearnings(ports),
				closeTo: async (_projectId, words, among) => {
					asked.push(among.map((each) => each.text));
					return /port/.test(words)
						? (among.find((each) => /old port/.test(each.text)) ?? null)
						: null;
				},
			})({
				projectId: "p1",
				step: { runId: "run-1", stepId: "s1" },
				notes: [{ text, scope }],
				by: "agents",
				readOutside: false,
			});
		const again = await report("Connect through the former port.", FLOW);
		expect(again).toEqual({
			trial: [],
			proposed: [],
			changes: [
				{
					kind: "changed",
					note: OLD,
					change: "seen-again",
					scope: FLOW,
					file: "learnings/accepted/flows/nightly/run-0.md",
				},
			],
		});
		expect(ports.folder.files.size).toBe(0);
		expect(asked[0]).toEqual([
			"Use the old port.",
			"Deploys wait for two people.",
		]);
		await report("Connect through the former port.", {
			kind: "flow",
			flow: "weekly",
		});
		expect(asked).toHaveLength(1);
		expect((await report("Use the old port.", NODE)).changes).toHaveLength(1);
		expect(asked).toHaveLength(1);
		expect((await report("Run make first.", FLOW)).trial).toHaveLength(1);
		expect(asked).toHaveLength(2);
		const flipped = await report("Never use the old port.", FLOW);
		expect(flipped.trial).toHaveLength(1);
		expect(asked).toHaveLength(2);
	});
});
