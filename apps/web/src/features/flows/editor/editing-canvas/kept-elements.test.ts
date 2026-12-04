import { describe, expect, test } from "bun:test";
import { keptElements } from "./kept-elements";

const node = (id: string, x: number, line: string) => ({
	id,
	position: { x, y: 0 },
	data: { sample: { kind: "output", text: line }, issues: [] as string[] },
});

describe("keptElements", () => {
	test("an element with the same content keeps its object, so React Flow skips it", () => {
		const before = [node("a", 0, "one"), node("b", 10, "two")];
		const next = [node("a", 0, "one"), node("b", 20, "two")];
		const kept = keptElements(before, next);
		expect(kept[0]).toBe(before[0]);
		expect(kept[1]).toBe(next[1]);
		expect(kept).toEqual(next);
	});

	test("the list itself stays when no element changed", () => {
		const before = [node("a", 0, "one"), node("b", 10, "two")];
		const next = [node("a", 0, "one"), node("b", 10, "two")];
		expect(keptElements(before, next)).toBe(before);
	});

	test("a change deep in the data, a new element or a new order is a new list", () => {
		const before = [node("a", 0, "one"), node("b", 10, "two")];
		const changed = keptElements(before, [
			node("a", 0, "one"),
			node("b", 10, "three"),
		]);
		expect(changed[1]?.data.sample.text).toBe("three");
		const added = keptElements(before, [...before, node("c", 0, "x")]);
		expect(added).toHaveLength(3);
		const turned = keptElements(before, [
			node("b", 10, "two"),
			node("a", 0, "one"),
		]);
		expect(turned).not.toBe(before);
		expect(turned[0]).toBe(before[1]);
	});
});
