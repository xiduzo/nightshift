import { sizeOfModel } from "@nightshift/flows";

type ModelSize = NonNullable<ReturnType<typeof sizeOfModel>>;

export type EnergyFigures = {
	large: number;
	mid: number;
	small: number;
	input: number;
	cached: number;
};

export type ModelTokens = {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
};

export type ModelFigure = ModelSize | number;

export type EnergyEstimate = { wh: number; unknownTokens: number };

export function estimateWh(
	byModel: Readonly<Record<string, ModelTokens>>,
	figures: EnergyFigures,
	figureOf: (model: string) => ModelFigure | null = sizeOfModel,
): EnergyEstimate {
	let wh = 0;
	let unknownTokens = 0;
	for (const [model, tokens] of Object.entries(byModel)) {
		const figure = model === "" ? null : figureOf(model);
		const all =
			tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite;
		if (figure === null) {
			unknownTokens += all;
			continue;
		}
		const outputLike =
			tokens.output +
			(tokens.input + tokens.cacheWrite) * figures.input +
			tokens.cacheRead * figures.cached;
		wh +=
			(outputLike / 1000) *
			(typeof figure === "number" ? figure : figures[figure]);
	}
	return { wh, unknownTokens };
}

export function runEnergy(
	byModel: Readonly<Record<string, ModelTokens>> | undefined,
	figures: EnergyFigures,
	sizes: Readonly<Record<string, ModelFigure>> = {},
): { wh: number } | null {
	if (!byModel) return null;
	const { wh, unknownTokens } = estimateWh(
		byModel,
		figures,
		(model) => sizes[model] ?? sizeOfModel(model),
	);
	return unknownTokens > 0 ? null : { wh };
}
