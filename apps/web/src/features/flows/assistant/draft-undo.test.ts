import { describe, expect, test } from "bun:test";
import { type Flow, newFlow } from "@nightshift/flows";
import { canUndo, undoDraft } from "./draft-undo";

function editorDraft(initial: Flow) {
	let draft = initial;
	return {
		readFlow: () => draft,
		changeFlow: (change: (flow: Flow) => Flow) => {
			draft = change(draft);
		},
	};
}

const before = newFlow();
const nodeId = before.nodes[0]?.id ?? "";
const named = (flow: Flow, name: string): Flow => ({
	...flow,
	nodes: flow.nodes.map((node) =>
		node.id === nodeId ? { ...node, name } : node,
	),
});
const after = named(before, "Proposed");

describe("Apply, then Undo", () => {
	test("brings the draft back", () => {
		const editor = editorDraft(before);
		editor.changeFlow(() => after);
		expect(undoDraft(editor, { before, after })).toBe(true);
		expect(editor.readFlow()).toBe(before);
	});

	test("still works after the editor made a new object of the same flow", () => {
		const editor = editorDraft(before);
		editor.changeFlow(() => after);
		editor.changeFlow((flow) => structuredClone(flow));
		expect(editor.readFlow()).not.toBe(after);
		expect(undoDraft(editor, { before, after })).toBe(true);
		expect(editor.readFlow()).toBe(before);
	});

	test("keeps a real change made since, and says it did not undo", () => {
		const editor = editorDraft(before);
		editor.changeFlow(() => after);
		editor.changeFlow((flow) => named(flow, "Mine"));
		const changed = editor.readFlow();
		expect(undoDraft(editor, { before, after })).toBe(false);
		expect(editor.readFlow()).toBe(changed);
	});

	test("canUndo: the same flow in a new object counts as unchanged", () => {
		expect(canUndo(after, after)).toBe(true);
		expect(canUndo(structuredClone(after), after)).toBe(true);
		expect(canUndo(before, after)).toBe(false);
	});
});
