import {
	type EnergyFigures,
	energyOfModel,
	type ModelFigure,
} from "@nightshift/flows";
import type { ComputerEnergy } from "../../contract";

export type ModelTokens = {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
};

export type RunEnergy = { wh: number; measuredWh: number; modelsWh: number };

export type RunEnergyFacts = {
	models?: Readonly<Record<string, ModelTokens>>;
	computer?: ComputerEnergy;
};

function modelsWhOf(
	byModel: Readonly<Record<string, ModelTokens>>,
	figures: EnergyFigures,
	yours: Readonly<Record<string, ModelFigure>>,
): number | null {
	let wh = 0;
	for (const [model, tokens] of Object.entries(byModel)) {
		const { input, output, cacheRead, cacheWrite } = tokens;
		if (input + output + cacheRead + cacheWrite === 0) continue;
		const perThousand = energyOfModel(model, figures, yours)?.wh;
		if (perThousand === undefined) return null;
		const outputLike =
			output +
			(input + cacheWrite) * figures.input +
			cacheRead * figures.cached;
		wh += (outputLike / 1000) * perThousand;
	}
	return wh;
}

export function energyOfRun(
	{ models, computer }: RunEnergyFacts,
	figures: EnergyFigures,
	yours: Readonly<Record<string, ModelFigure>> = {},
): RunEnergy | null {
	const modelsWh = models ? modelsWhOf(models, figures, yours) : 0;
	if (modelsWh === null || (!models && !computer)) return null;
	const computerWh = computer?.wh ?? 0;
	return {
		wh: modelsWh + computerWh,
		measuredWh: computer?.kind === "measured" ? computer.wh : 0,
		modelsWh,
	};
}
