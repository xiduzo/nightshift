import { describe, expect, test } from "bun:test";
import { CURRENT_FOR_MS, mayBeCurrent } from "./current-index";

describe("mayBeCurrent", () => {
	const kept = { opening: 2, at: 1_000, files: 9 };

	test("holds for the same opening of the index, until CURRENT_FOR_MS after the walk", () => {
		expect(mayBeCurrent(kept, 2, 1_000 + CURRENT_FOR_MS - 1)).toBe(true);
		expect(mayBeCurrent(kept, 2, 1_000 + CURRENT_FOR_MS)).toBe(false);
		expect(mayBeCurrent(kept, 3, 1_000)).toBe(false);
		expect(mayBeCurrent(undefined, 2, 1_000)).toBe(false);
	});
});
