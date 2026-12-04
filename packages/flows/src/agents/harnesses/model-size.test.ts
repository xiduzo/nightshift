import { describe, expect, test } from "bun:test";
import { energyOfModel, figureOfModel } from "./model-size";

const FIGURES = { large: 1.5, mid: 0.5, small: 0.15 };

const sizeOfModel = (model: string) => figureOfModel(model)?.figure ?? null;

describe("the size of a model name", () => {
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

describe("figureOfModel", () => {
	test("your own figure wins, then your size, then the size of the name", () => {
		expect(
			figureOfModel("claude-opus-4-5", { "claude-opus-4-5": 0.8 }),
		).toEqual({ figure: 0.8, yours: true });
		expect(
			figureOfModel("claude-opus-4-5", { "claude-opus-4-5": "small" }),
		).toEqual({ figure: "small", yours: true });
		expect(figureOfModel("claude-opus-4-5", { "llama3.2": "small" })).toEqual({
			figure: "large",
			yours: false,
		});
	});

	test("a model without a size or a figure has none", () => {
		expect(figureOfModel("llama3.2")).toBeNull();
		expect(figureOfModel("  ", { "  ": "small" })).toBeNull();
		expect(figureOfModel("toString")).toBeNull();
	});
});

describe("energyOfModel", () => {
	test("a size gives the figure of that size, an own figure counts as it is", () => {
		const whOf = (model: string, yours = {}) =>
			energyOfModel(model, FIGURES, yours)?.wh ?? null;
		expect(whOf("claude-sonnet-4-5")).toBe(0.5);
		expect(whOf("llama3.2", { "llama3.2": "small" })).toBe(0.15);
		expect(whOf("qwen3:8b", { "qwen3:8b": 0.05 })).toBe(0.05);
		expect(whOf("llama3.2")).toBeNull();
	});

	test("the grade of a figure: A to 0.15, B to 0.5, C to 1, D above", () => {
		const grades = [0.1, 0.15, 0.16, 0.5, 0.9, 1, 1.5].map(
			(own) => energyOfModel("m", FIGURES, { m: own })?.grade,
		);
		expect(grades).toEqual(["A", "A", "B", "B", "C", "C", "D"]);
		expect(energyOfModel("claude-opus-4-5", FIGURES)).toEqual({
			wh: 1.5,
			grade: "D",
		});
	});
});
