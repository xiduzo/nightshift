import { describe, expect, test } from "bun:test";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { fakeMeaning } from "../../search/adapters/out/in-memory-neighbours";
import { inMemoryLearningsPorts } from "../adapters/out/in-memory-neighbours";
import { listWaitingLearnings } from "./list-waiting-learnings";

const comparing = (compared: string[]) =>
	fakeMeaning({
		closeNotesAt: 0.9,
		embeddings: {
			async embedDocuments(texts) {
				compared.push(...texts);
				return texts.map((text) => (text === "One." ? [0, 1] : [1, 0]));
			},
			embedQuery: async () => [1, 0],
		},
	});

async function setup(
	files: Record<string, { text: string; at: number; only?: "host" }>,
) {
	const ports = inMemoryLearningsPorts();
	for (const [path, { text, at, only }] of Object.entries(files)) {
		await ports.sync.publish("p1", path, text, at, only ?? "here");
	}
	return ports;
}

describe("listWaitingLearnings", () => {
	test("a note that changes a kept note says which, with the words of that note", async () => {
		const vpn = noteId("The import needs the VPN.");
		const gone = noteId("Nobody kept this.");
		const ports = await setup({
			"learnings/proposed/run-1.md": {
				text: `- Better.\n  For the flow nightly.\n  Replaces the kept note ${vpn}.\n- New.\n- It moved.\n  Retires the kept note ${gone}.\n`,
				at: 1,
			},
			"learnings/accepted/flows/nightly/told-ada.md": {
				text: "- The import needs the VPN.\n",
				at: 1,
			},
		});
		const [learning] = await listWaitingLearnings(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
		});
		expect(learning?.notes).toEqual(["Better.", "New.", "It moved."]);
		expect(learning?.changes).toEqual([
			{ kind: "replaces", id: vpn, note: "The import needs the VPN." },
			null,
			{ kind: "retires", id: gone, note: null },
		]);
	});

	test("each note has the scope it is proposed for, and the project when no line says", async () => {
		const ports = await setup({
			"learnings/proposed/run-1.md": {
				text: "- Of the flow.\n  For the flow nightly.\n- Of the project.\n- Of the node.\n  For the node review/fix of the flow nightly.\n",
				at: 1,
			},
		});
		const [learning] = await listWaitingLearnings(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			onlyHere: true,
		});
		expect(learning?.notes).toEqual([
			"Of the flow.",
			"Of the project.",
			"Of the node.",
		]);
		expect(learning?.scopes).toEqual([
			{ kind: "flow", flow: "nightly" },
			{ kind: "project" },
			{ kind: "node", flow: "nightly", node: "review/fix" },
		]);
	});

	test("a file with any other name does not wait, and the newest come first", async () => {
		const ports = await setup({
			"learnings/proposed/run-1.s1.md": { text: "- One.\n", at: 1 },
			"learnings/proposed/run-2.s1.md": { text: "- Two.\n", at: 2 },
			"learnings/proposed/notes.txt": { text: "- No.\n", at: 3 },
			"learnings/accepted/run-0.md": { text: "- Kept.\n", at: 4 },
		});
		const list = await listWaitingLearnings(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			onlyHere: true,
		});
		expect(list).toEqual([
			{
				id: "run-2.s1.md",
				runId: "run-2",
				stepId: "s1",
				notes: ["Two."],
				scopes: [{ kind: "project" }],
				changes: [null],
				proposedAt: 2,
			},
			{
				id: "run-1.s1.md",
				runId: "run-1",
				stepId: "s1",
				notes: ["One."],
				scopes: [{ kind: "project" }],
				changes: [null],
				proposedAt: 1,
			},
		]);
	});

	test("asks a Host that fails only once in one read", async () => {
		const ports = await setup({
			"learnings/proposed/run-1.s1.md": {
				text: "- One.\n",
				at: 1,
				only: "host",
			},
			"learnings/proposed/run-2.s1.md": {
				text: "- Two.\n",
				at: 2,
				only: "host",
			},
		});
		ports.archive.down = true;
		const list = await listWaitingLearnings(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
		});
		expect(list.map((learning) => learning.notes)).toEqual([[], []]);
		expect(ports.archive.calls).toHaveLength(1);
	});

	test("only here: the Host is not asked, what is not here has no notes, and nothing is compared", async () => {
		const ports = await setup({
			"learnings/proposed/run-1.s1.md": {
				text: "- One.\n",
				at: 1,
				only: "host",
			},
			"learnings/proposed/run-2.s1.md": { text: "- Two.\n", at: 2 },
		});
		const compared: string[] = [];
		ports.search.meaning.set(comparing(compared));
		const list = await listWaitingLearnings(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			onlyHere: true,
		});
		expect(list.map((learning) => learning.notes)).toEqual([["Two."], []]);
		expect(ports.archive.calls).toEqual([]);
		for (let turn = 0; turn < 20; turn++) await Promise.resolve();
		expect(compared).toEqual([]);
	});

	test("puts the close notes on each note, compared with the kept ones, and tells the screens when the vectors are ready", async () => {
		const ports = await setup({
			"learnings/proposed/run-1.s1.md": { text: "- One.\n- Two.\n", at: 1 },
			"learnings/accepted/run-0.md": { text: "- Kept.\n", at: 0 },
		});
		const compared: string[] = [];
		ports.search.meaning.set(comparing(compared));
		const read = () =>
			listWaitingLearnings(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
			});
		expect((await read())[0]?.nearTo).toBeUndefined();
		while (ports.notifications.told.length === 0) await Promise.resolve();
		expect(compared).toEqual(["One.", "Two.", "Kept."]);
		expect(ports.notifications.told).toEqual([["s1", "p1"]]);
		expect((await read())[0]?.nearTo).toEqual([
			[],
			[{ id: "run-0.md", note: "Kept.", kept: true, similarity: 1 }],
		]);
	});

	test("a project this computer does not have has nothing waiting", async () => {
		const ports = inMemoryLearningsPorts();
		expect(
			await listWaitingLearnings(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p9",
			}),
		).toEqual([]);
	});

	test("only a Member of the Space lists the learnings that wait", async () => {
		const ports = await setup({});
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				listWaitingLearnings(ports)(actor, {
					spaceId: "space-1",
					projectId: "p1",
				}),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});
