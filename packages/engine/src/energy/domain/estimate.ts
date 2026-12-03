export const MODEL_SIZES = ["large", "mid", "small"] as const;
export type ModelSize = (typeof MODEL_SIZES)[number];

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

const SIZE_PATTERNS: readonly [RegExp, ModelSize][] = [
	[/haiku|(^|[-_/])mini\b|flash|nano|lite\b|small/i, "small"],
	[/opus|gpt-5(?!.*mini)|-pro\b|ultra|large/i, "large"],
	[/sonnet|gpt-4o|gpt-4\.1|medium|mistral/i, "mid"],
];

export function sizeOfModel(model: string): ModelSize | null {
	for (const [pattern, size] of SIZE_PATTERNS) {
		if (pattern.test(model)) return size;
	}
	return null;
}

export type EnergyEstimate = { wh: number; unknownTokens: number };

export function estimateWh(
	byModel: Readonly<Record<string, ModelTokens>>,
	figures: EnergyFigures,
	sizeOf: (model: string) => ModelSize | null = sizeOfModel,
): EnergyEstimate {
	let wh = 0;
	let unknownTokens = 0;
	for (const [model, tokens] of Object.entries(byModel)) {
		const size = model === "" ? null : sizeOf(model);
		const all =
			tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite;
		if (size === null) {
			unknownTokens += all;
			continue;
		}
		const outputLike =
			tokens.output +
			(tokens.input + tokens.cacheWrite) * figures.input +
			tokens.cacheRead * figures.cached;
		wh += (outputLike / 1000) * figures[size];
	}
	return { wh, unknownTokens };
}

export function runEnergy(
	byModel: Readonly<Record<string, ModelTokens>> | undefined,
	figures: EnergyFigures,
): { wh: number } | null {
	if (!byModel) return null;
	const { wh, unknownTokens } = estimateWh(byModel, figures);
	return unknownTokens > 0 ? null : { wh };
}
