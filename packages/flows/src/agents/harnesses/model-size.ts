const MODEL_SIZES = ["large", "mid", "small"] as const;
type ModelSize = (typeof MODEL_SIZES)[number];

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

const ENERGY_GRADES = ["A", "B", "C", "D"] as const;
type EnergyGrade = (typeof ENERGY_GRADES)[number];

const GRADE_TOPS: readonly [number, EnergyGrade][] = [
	[0.15, "A"],
	[0.5, "B"],
	[1, "C"],
];

export function energyGradeOf(whPerThousandOutput: number): EnergyGrade {
	for (const [top, grade] of GRADE_TOPS) {
		if (whPerThousandOutput <= top) return grade;
	}
	return "D";
}
