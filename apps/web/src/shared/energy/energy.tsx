import { formatWh } from "@nightshift/client";
import { energyGradeOf, sizeOfModel } from "@nightshift/flows";

export function shareOf(part: number, whole: number | null): number | null {
	if (whole === null || whole <= 0) return null;
	return Math.round((part / whole) * 100);
}

export function cleanerPercent(cleaner: { in: number; of: number }): number {
	return Math.round((cleaner.in / cleaner.of) * 100);
}

export function EstimateNote() {
	return (
		<span className="text-status-waiting">
			≈ Energy is an estimate from the tokens of each model. Not exact.
		</span>
	);
}

export function GridSource() {
	return (
		<span className="text-muted-foreground">
			The forecast is for the grid of a whole country, not for your own power.
			Data: Energy-Charts, Fraunhofer ISE, CC BY 4.0.
		</span>
	);
}

export function gradeOfModel(
	model: string,
	figures: { large: number; mid: number; small: number },
	sizes: Readonly<Record<string, ModelFigure>> = {},
): { grade: ReturnType<typeof energyGradeOf>; wh: number } | null {
	const { size, own } = modelSizeOf(model, sizes);
	const wh = own ?? (size === null ? null : figures[size]);
	if (wh === null) return null;
	return { grade: energyGradeOf(wh), wh };
}

export type ModelSize = "large" | "mid" | "small";
export type ModelFigure = ModelSize | number;

export const MODEL_SIZE_LABELS: Record<ModelSize, string> = {
	large: "Large",
	mid: "Mid-size",
	small: "Small",
};

export function modelSizeOf(
	model: string,
	sizes: Readonly<Record<string, ModelFigure>> = {},
): { size: ModelSize | null; own: number | null; yours: boolean } {
	const yours = sizes[model];
	if (typeof yours === "number") return { size: null, own: yours, yours: true };
	return yours
		? { size: yours, own: null, yours: true }
		: { size: sizeOfModel(model), own: null, yours: false };
}

export function measuredWords(
	totalWh: number,
	measuredWh: number,
): string | null {
	if (measuredWh <= 0) return null;
	if (measuredWh >= totalWh) {
		return `All ${formatWh(measuredWh)} was measured on your computers.`;
	}
	return `Of that, ${formatWh(measuredWh)} was measured on your computers. The rest is an estimate of the models.`;
}
