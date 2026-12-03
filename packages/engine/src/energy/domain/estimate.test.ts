import { describe, expect, test } from "bun:test";
import { type EnergyFigures, estimateWh, runEnergy } from "./estimate";

const PUBLISHED_FIGURES: EnergyFigures = {
	large: 1.5,
	mid: 0.5,
	small: 0.15,
	input: 1 / 20,
	cached: 1 / 100,
};

describe("estimateWh", () => {
	test("output tokens times the size average, input at 1/20 and cached at 1/100", () => {
		const { wh, unknownTokens } = estimateWh(
			{
				"claude-sonnet-4-5": {
					input: 20_000,
					output: 1_000,
					cacheRead: 100_000,
					cacheWrite: 0,
				},
			},
			PUBLISHED_FIGURES,
		);
		expect(wh).toBeCloseTo(((1_000 + 1_000 + 1_000) / 1000) * 0.5);
		expect(unknownTokens).toBe(0);
	});

	test("the tokens of a model without a size are counted apart", () => {
		expect(
			estimateWh(
				{
					"": { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
					"qwen2.5:7b": { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 },
				},
				PUBLISHED_FIGURES,
			),
		).toEqual({ wh: 0, unknownTokens: 17 });
	});

	test("a changed figure changes the estimate", () => {
		const tokens = {
			"claude-opus-4-5": {
				input: 0,
				output: 2_000,
				cacheRead: 0,
				cacheWrite: 0,
			},
		};
		expect(estimateWh(tokens, PUBLISHED_FIGURES).wh).toBeCloseTo(3);
		expect(
			estimateWh(tokens, { ...PUBLISHED_FIGURES, large: 2 }).wh,
		).toBeCloseTo(4);
	});
});

describe("runEnergy", () => {
	test("a run with tokens of a model without a size is not known", () => {
		const sonnet = { input: 0, output: 1000, cacheRead: 0, cacheWrite: 0 };
		expect(
			runEnergy({ "claude-sonnet-4-5": sonnet }, PUBLISHED_FIGURES),
		).toEqual({
			wh: 0.5,
		});
		expect(
			runEnergy({ "claude-sonnet-4-5": sonnet, "": sonnet }, PUBLISHED_FIGURES),
		).toBeNull();
		expect(runEnergy(undefined, PUBLISHED_FIGURES)).toBeNull();
	});

	test("a size the person set wins over the name, and gives a model without one a size", () => {
		const tokens = { input: 0, output: 1000, cacheRead: 0, cacheWrite: 0 };
		expect(
			runEnergy({ "llama3.2": tokens }, PUBLISHED_FIGURES, {
				"llama3.2": "small",
			}),
		).toEqual({ wh: 0.15 });
		expect(
			runEnergy({ "claude-sonnet-4-5": tokens }, PUBLISHED_FIGURES, {
				"claude-sonnet-4-5": "large",
			}),
		).toEqual({ wh: 1.5 });
	});

	test("an own figure of the person counts in Wh per 1,000 output tokens", () => {
		const tokens = { input: 0, output: 2000, cacheRead: 0, cacheWrite: 0 };
		expect(
			runEnergy({ "claude-opus-4-5": tokens }, PUBLISHED_FIGURES, {
				"claude-opus-4-5": 0.8,
			}),
		).toEqual({ wh: 1.6 });
		expect(
			runEnergy({ "qwen3:8b": tokens }, PUBLISHED_FIGURES, {
				"qwen3:8b": 0.05,
			}),
		).toEqual({ wh: 0.1 });
	});
});
