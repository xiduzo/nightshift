import { describe, expect, test } from "bun:test";
import { instant, parseInstant } from "@nightshift/time";
import { noteId } from "../../../contract";
import {
	filesUnder,
	keptNoteItems,
	namespaceOfFile,
	scopeNamespace,
	underNamespace,
} from "./kept-notes";

describe("the kept notes as a store names them", () => {
	test("a scope is a namespace, and a kept file has the namespace of its folder", () => {
		expect(scopeNamespace("p1", { kind: "project" })).toEqual([
			"p1",
			"project",
		]);
		expect(scopeNamespace("p1", { kind: "flow", flow: "nightly" })).toEqual([
			"p1",
			"flow",
			"nightly",
		]);
		expect(
			scopeNamespace("p1", {
				kind: "node",
				flow: "nightly",
				node: "review/fix",
			}),
		).toEqual(["p1", "flow", "nightly", "node", "review", "fix"]);
		expect(namespaceOfFile("p1", "learnings/accepted/told-ada.md")).toEqual([
			"p1",
			"project",
		]);
		expect(
			namespaceOfFile(
				"p1",
				"learnings/accepted/flows/nightly/nodes/review/fix/run-1.md",
			),
		).toEqual(["p1", "flow", "nightly", "node", "review", "fix"]);
		for (const path of [
			"learnings/accepted/notes.txt",
			"learnings/proposed/run-1.md",
			"wiki/Home.md",
		]) {
			expect(namespaceOfFile("p1", path)).toBeNull();
		}
	});

	test("a namespace is under its own start, and under no other", () => {
		const node = ["p1", "flow", "nightly", "node", "fix"];
		expect(underNamespace(node, ["p1"])).toBe(true);
		expect(underNamespace(node, ["p1", "flow", "nightly"])).toBe(true);
		expect(underNamespace(node, node)).toBe(true);
		expect(underNamespace(node, ["p1", "flow", "weekly"])).toBe(false);
		expect(underNamespace(["p1", "project"], node)).toBe(false);
	});

	test("the files under a namespace: only kept markdown files, of that scope and below", () => {
		const files = [
			"learnings/accepted/told-ada.md",
			"learnings/accepted/notes.txt",
			"learnings/accepted/flows/nightly/run-1.md",
			"learnings/accepted/flows/nightly/nodes/fix/run-1.md",
			"learnings/accepted/flows/weekly/run-2.md",
			"learnings/proposed/run-3.md",
			"wiki/Home.md",
		].map((path) => ({ path, changedAt: 1 }));
		const under = (...prefix: string[]) =>
			filesUnder(files, prefix).map((file) => file.path);
		expect(under("p1")).toHaveLength(4);
		expect(under("p1", "project")).toEqual(["learnings/accepted/told-ada.md"]);
		expect(under("p1", "flow", "nightly")).toEqual([
			"learnings/accepted/flows/nightly/nodes/fix/run-1.md",
			"learnings/accepted/flows/nightly/run-1.md",
		]);
		expect(under("p1", "flow", "nightly", "node", "fix")).toEqual([
			"learnings/accepted/flows/nightly/nodes/fix/run-1.md",
		]);
		expect(under()).toEqual([]);
	});

	test("a note is an item: its id as key, and who kept it, when and in which file", () => {
		const changedAt = parseInstant("2026-11-20T10:00:00Z");
		const [told, whole] = keptNoteItems("p1", [
			{
				path: "learnings/accepted/flows/nightly/told-ada.md",
				text: "# Learnings people told\n\n- Deploys wait for two people.\n  Told by Ada Lovelace on 2026-11-16.\n- Kept whole.\n",
				changedAt,
			},
		]);
		expect(told).toMatchObject({
			namespace: ["p1", "flow", "nightly"],
			key: noteId("Deploys wait for two people."),
			value: {
				text: "Deploys wait for two people.",
				keptOn: "2026-11-16",
				by: "Ada Lovelace",
				file: "learnings/accepted/flows/nightly/told-ada.md",
			},
		});
		expect(instant(told?.createdAt as Date)).toBe(
			parseInstant("2026-11-16T00:00:00Z"),
		);
		expect(instant(told?.updatedAt as Date)).toBe(changedAt);
		expect(whole?.value).toMatchObject({ keptOn: null, by: null });
		expect(instant(whole?.createdAt as Date)).toBe(changedAt);
	});
});
