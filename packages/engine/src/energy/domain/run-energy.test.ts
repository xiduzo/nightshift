import { describe, expect, test } from "bun:test";
import type { EnergyFigures } from "@nightshift/flows";
import { energyOfRun, type ModelTokens } from "./run-energy";

const PUBLISHED_FIGURES: EnergyFigures = {
	large: 1.5,
	mid: 0.5,
	small: 0.15,
	input: 1 / 20,
	cached: 1 / 100,
};

const outputOnly = (output: number): ModelTokens => ({
	input: 0,
	output,
	cacheRead: 0,
	cacheWrite: 0,
});

describe("the models of a run", () => {
	test("output tokens times the size figure, input at 1/20 and cached at 1/100", () => {
		const energy = energyOfRun(
			{
				models: {
					"claude-sonnet-4-5": {
						input: 20_000,
						output: 1_000,
						cacheRead: 100_000,
						cacheWrite: 0,
					},
				},
			},
			PUBLISHED_FIGURES,
		);
		expect(energy?.wh).toBeCloseTo(((1_000 + 1_000 + 1_000) / 1000) * 0.5);
		expect(energy?.modelsWh).toBe(energy?.wh ?? -1);
		expect(energy?.measuredWh).toBe(0);
	});

	test("a changed figure changes the estimate", () => {
		const models = { "claude-opus-4-5": outputOnly(2_000) };
		expect(energyOfRun({ models }, PUBLISHED_FIGURES)?.wh).toBeCloseTo(3);
		expect(
			energyOfRun({ models }, { ...PUBLISHED_FIGURES, large: 2 })?.wh,
		).toBeCloseTo(4);
	});

	test("a run with tokens of a model without a size is not known", () => {
		const sonnet = outputOnly(1000);
		expect(
			energyOfRun(
				{ models: { "claude-sonnet-4-5": sonnet } },
				PUBLISHED_FIGURES,
			),
		).toEqual({ wh: 0.5, measuredWh: 0, modelsWh: 0.5 });
		expect(
			energyOfRun(
				{ models: { "claude-sonnet-4-5": sonnet, "": sonnet } },
				PUBLISHED_FIGURES,
			),
		).toBeNull();
		expect(
			energyOfRun({ models: { "qwen2.5:7b": sonnet } }, PUBLISHED_FIGURES),
		).toBeNull();
		expect(
			energyOfRun(
				{ models: { "claude-sonnet-4-5": sonnet, "": outputOnly(0) } },
				PUBLISHED_FIGURES,
			)?.wh,
		).toBe(0.5);
	});

	test("your size and your own figure count over the name", () => {
		expect(
			energyOfRun(
				{ models: { "llama3.2": outputOnly(1000) } },
				PUBLISHED_FIGURES,
				{
					"llama3.2": "small",
				},
			)?.wh,
		).toBe(0.15);
		expect(
			energyOfRun(
				{ models: { "claude-opus-4-5": outputOnly(2000) } },
				PUBLISHED_FIGURES,
				{ "claude-opus-4-5": 0.8 },
			)?.wh,
		).toBe(1.6);
	});
});

describe("the computer of a run", () => {
	const models = { "claude-sonnet-4-5": outputOnly(1000) };

	test("a measured figure adds to the models and counts as measured", () => {
		expect(
			energyOfRun(
				{ models, computer: { wh: 2, kind: "measured" } },
				PUBLISHED_FIGURES,
			),
		).toEqual({ wh: 2.5, measuredWh: 2, modelsWh: 0.5 });
	});

	test("a figure from CPU time adds to the models and is not measured", () => {
		expect(
			energyOfRun(
				{ models, computer: { wh: 2, kind: "cpu" } },
				PUBLISHED_FIGURES,
			),
		).toEqual({ wh: 2.5, measuredWh: 0, modelsWh: 0.5 });
	});

	test("a run without models has the energy of its computer alone", () => {
		expect(
			energyOfRun({ computer: { wh: 1, kind: "measured" } }, PUBLISHED_FIGURES),
		).toEqual({ wh: 1, measuredWh: 1, modelsWh: 0 });
	});

	test("an unknown model makes the whole run not known, even with a computer figure", () => {
		expect(
			energyOfRun(
				{
					models: { "llama3.2": outputOnly(1000) },
					computer: { wh: 1, kind: "measured" },
				},
				PUBLISHED_FIGURES,
			),
		).toBeNull();
	});

	test("a run without models and without a computer figure is not known", () => {
		expect(energyOfRun({}, PUBLISHED_FIGURES)).toBeNull();
	});
});
