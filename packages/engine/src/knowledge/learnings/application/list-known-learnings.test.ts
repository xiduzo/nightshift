import { describe, expect, test } from "bun:test";
import { noteId } from "../../../contract";
import { inMemoryLearningsPorts } from "../adapters/out/in-memory-neighbours";
import { listKnownLearnings } from "./list-known-learnings";

/** The use case listKnownLearnings, on in-memory adapters. */

describe("listKnownLearnings", () => {
	test("gives the waiting notes newest first, and the kept ones with their ids, and asks no Host", async () => {
		const ports = inMemoryLearningsPorts();
		const files: [string, string, number][] = [
			["learnings/proposed/run-1.s1.md", "- Old.\n", 1],
			["learnings/proposed/run-2.s1.md", "- New.\n", 2],
			["learnings/accepted/run-0.md", "- Kept.\n", 0],
			["learnings/proposed/run-3.s1.md", "", 3],
		];
		for (const [path, text, at] of files) {
			const where = text ? "here" : "nowhere";
			await ports.sync.publish("p1", path, text, at, where);
		}
		expect(await listKnownLearnings(ports)({ projectId: "p1" })).toEqual({
			waiting: ["New.", "Old."],
			waitingScopes: [{ kind: "project" }, { kind: "project" }],
			kept: [
				{ id: noteId("Kept."), text: "Kept.", scope: { kind: "project" } },
			],
		});
		expect(ports.archive.calls).toEqual([]);
	});

	test("a note of a flow or a node has its scope, waiting or kept, and a retired note is not known", async () => {
		const ports = inMemoryLearningsPorts();
		const files: [string, string, number][] = [
			[
				"learnings/proposed/run-1.md",
				"- Waits.\n  For the node review/fix of the flow nightly.\n- Waits too.\n",
				2,
			],
			["learnings/accepted/told-ada.md", "- Kept.\n", 1],
			["learnings/accepted/flows/nightly/run-0.md", "- Kept for it.\n", 1],
			["learnings/retired/told-ada.md", "- Retired.\n", 1],
		];
		for (const [path, text, at] of files) {
			await ports.sync.publish("p1", path, text, at, "here");
		}
		const known = await listKnownLearnings(ports)({ projectId: "p1" });
		expect(known.waiting).toEqual([
			"[node review/fix of flow nightly] Waits.",
			"Waits too.",
		]);
		expect(known.waitingScopes).toEqual([
			{ kind: "node", flow: "nightly", node: "review/fix" },
			{ kind: "project" },
		]);
		expect(known.kept).toEqual([
			{
				id: noteId("Kept for it."),
				text: "Kept for it.",
				scope: { kind: "flow", flow: "nightly" },
			},
			{ id: noteId("Kept."), text: "Kept.", scope: { kind: "project" } },
		]);
	});
});
