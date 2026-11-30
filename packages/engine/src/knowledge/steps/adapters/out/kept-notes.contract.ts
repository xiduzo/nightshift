import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { noteId } from "../../../../contract";
import type { KeptNotes } from "../../application/ports";

export type KeptNotesUnderTest = {
	notes: KeptNotes;
	put(
		projectId: string,
		path: string,
		text: string,
		changedAt?: number,
	): Promise<void>;
	close(): Promise<void>;
};

const TOLD = "learnings/accepted/told-ada.md";
const FLOW = "learnings/accepted/flows/nightly/run-1.md";
const NODE = "learnings/accepted/flows/nightly/nodes/review/fix/run-1.md";
const ALL = { limit: 100 };

export function keptNotesContract(
	name: string,
	make: () => Promise<KeptNotesUnderTest>,
): void {
	describe(`KeptNotes contract: ${name}`, () => {
		let under: KeptNotesUnderTest;
		beforeEach(async () => {
			under = await make();
			await under.put(
				"p1",
				TOLD,
				"# Learnings people told\n\n- Deploys wait for two people.\n  Told by Ada on 2026-11-16.\n",
			);
			await under.put("p1", FLOW, "- Of the flow.\n");
			await under.put("p1", NODE, "- Of the node.\n");
			await under.put("p1", "learnings/proposed/run-9.md", "- Waits.\n");
			await under.put("p1", "wiki/Home.md", "- A list of the wiki.\n");
			await under.put("p2", TOLD, "- Of another project.\n");
		});
		afterEach(async () => {
			await under.close();
		});

		const texts = async (...prefix: string[]) =>
			(await under.notes.search(prefix, ALL)).map((item) => item.value.text);

		test("a project with no kept file has no note", async () => {
			expect(await under.notes.search(["p3"], ALL)).toEqual([]);
			expect(await under.notes.search([], ALL)).toEqual([]);
		});

		test("a search by the project finds every kept note of it, and no other file's", async () => {
			expect((await texts("p1")).sort()).toEqual([
				"Deploys wait for two people.",
				"Of the flow.",
				"Of the node.",
			]);
		});

		test("a search by a namespace finds the notes of that scope and below", async () => {
			expect(await texts("p1", "project")).toEqual([
				"Deploys wait for two people.",
			]);
			expect((await texts("p1", "flow", "nightly")).sort()).toEqual([
				"Of the flow.",
				"Of the node.",
			]);
			expect(
				await texts("p1", "flow", "nightly", "node", "review", "fix"),
			).toEqual(["Of the node."]);
			expect(await texts("p1", "flow", "weekly")).toEqual([]);
		});

		test("an item names its scope, its note, and who kept it, when and where", async () => {
			const [item] = await under.notes.search(["p1", "project"], ALL);
			expect(item).toMatchObject({
				namespace: ["p1", "project"],
				key: noteId("Deploys wait for two people."),
				value: {
					text: "Deploys wait for two people.",
					keptOn: "2026-11-16",
					by: "Ada",
					file: TOLD,
				},
			});
		});

		test("a search after a file changed gives what the file holds now", async () => {
			await under.put(
				"p1",
				FLOW,
				"- Of the flow, changed.\n- And one more.\n",
				2,
			);
			await under.put(
				"p1",
				"learnings/accepted/flows/nightly/b.md",
				"- New.\n",
			);
			expect((await texts("p1", "flow", "nightly")).sort()).toEqual([
				"And one more.",
				"New.",
				"Of the flow, changed.",
				"Of the node.",
			]);
		});

		test("a note on trial is in the namespace of its scope, with the kept note it replaces", async () => {
			const old = noteId("Of the flow.");
			await under.put(
				"p1",
				"learnings/trial/flows/nightly/run-2.md",
				`- Of the flow, tried.\n  On trial since 2026-11-20.\n  Replaces the kept note ${old}.\n`,
			);
			await under.put(
				"p1",
				"learnings/retired/flows/nightly/a.md",
				"- Gone.\n",
			);
			const items = await under.notes.search(["p1", "flow", "nightly"], ALL);
			expect(
				items
					.filter((item) => item.namespace.length === 3)
					.map(({ value }) => [value.text, value.trial, value.replaces])
					.sort(),
			).toEqual([
				["Of the flow, tried.", true, old],
				["Of the flow.", false, null],
			]);
		});

		test("gives at most the limit", async () => {
			expect(await under.notes.search(["p1"], { limit: 2 })).toHaveLength(2);
		});
	});
}
