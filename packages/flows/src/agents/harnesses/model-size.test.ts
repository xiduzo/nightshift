import { describe, expect, test } from "bun:test";
import { energyGradeOf, sizeOfModel } from "./model-size";

describe("sizeOfModel", () => {
	test("names the size from the model name", () => {
		expect(sizeOfModel("claude-opus-4-5")).toBe("large");
		expect(sizeOfModel("opus")).toBe("large");
		expect(sizeOfModel("anthropic/claude-sonnet-4-5")).toBe("mid");
		expect(sizeOfModel("sonnet")).toBe("mid");
		expect(sizeOfModel("claude-haiku-4-5")).toBe("small");
		expect(sizeOfModel("gpt-5")).toBe("large");
		expect(sizeOfModel("gpt-5-mini")).toBe("small");
		expect(sizeOfModel("gemini-2.5-pro")).toBe("large");
		expect(sizeOfModel("gemini-2.5-flash")).toBe("small");
		expect(sizeOfModel("gpt-4o")).toBe("mid");
	});

	test("a name that matches no size has none", () => {
		expect(sizeOfModel("llama3.2")).toBeNull();
		expect(sizeOfModel("")).toBeNull();
	});
});

test("the grade of a figure: A to 0.15, B to 0.5, C to 1, D above", () => {
	expect([0.1, 0.15, 0.16, 0.5, 0.9, 1, 1.5].map(energyGradeOf)).toEqual([
		"A",
		"A",
		"B",
		"B",
		"C",
		"C",
		"D",
	]);
});
