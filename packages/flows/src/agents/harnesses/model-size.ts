export const MODEL_SIZES = ["large", "mid", "small"] as const;
export type ModelSize = (typeof MODEL_SIZES)[number];
export type ModelFigure = ModelSize | number;

export type EnergyFigures = {
	large: number;
	mid: number;
	small: number;
	input: number;
	cached: number;
};

const SIZE_PATTERNS: readonly [RegExp, ModelSize][] = [
	[/haiku|(^|[-_/])mini\b|flash|nano|lite\b|small/i, "small"],
	[/opus|gpt-5(?!.*mini)|-pro\b|ultra|large/i, "large"],
	[/sonnet|gpt-4o|gpt-4\.1|medium|mistral/i, "mid"],
];

function sizeOfModel(model: string): ModelSize | null {
	for (const [pattern, size] of SIZE_PATTERNS) {
		if (pattern.test(model)) return size;
	}
	return null;
}

export function figureOfModel(
	model: string,
	yours: Readonly<Record<string, ModelFigure>> = {},
): { figure: ModelFigure; yours: boolean } | null {
	if (model.trim() === "") return null;
	const own = Object.hasOwn(yours, model) ? yours[model] : undefined;
	if (own !== undefined) return { figure: own, yours: true };
	const size = sizeOfModel(model);
	return size === null ? null : { figure: size, yours: false };
}

const ENERGY_GRADES = ["A", "B", "C", "D"] as const;
type EnergyGrade = (typeof ENERGY_GRADES)[number];

const GRADE_TOPS: readonly [number, EnergyGrade][] = [
	[0.15, "A"],
	[0.5, "B"],
	[1, "C"],
];

function energyGradeOf(whPerThousandOutput: number): EnergyGrade {
	for (const [top, grade] of GRADE_TOPS) {
		if (whPerThousandOutput <= top) return grade;
	}
	return "D";
}

export function energyOfModel(
	model: string,
	figures: Pick<EnergyFigures, ModelSize>,
	yours: Readonly<Record<string, ModelFigure>> = {},
): { wh: number; grade: EnergyGrade } | null {
	const picked = figureOfModel(model, yours);
	if (picked === null) return null;
	const wh =
		typeof picked.figure === "number" ? picked.figure : figures[picked.figure];
	return { wh, grade: energyGradeOf(wh) };
}
