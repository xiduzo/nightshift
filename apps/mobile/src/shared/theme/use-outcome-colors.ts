import { type OutcomeColor, outcomeColors } from "@nightshift/flows";
import { useCSSVariable } from "uniwind";
import { outcomeVariable } from "./outcome-variables";

const VARIABLES = outcomeColors.map(outcomeVariable);

export function useOutcomeColors(): Partial<Record<OutcomeColor, string>> {
	const values = useCSSVariable(VARIABLES);
	const colors: Partial<Record<OutcomeColor, string>> = {};
	outcomeColors.forEach((color, at) => {
		const value = values[at];
		if (typeof value === "string") colors[color] = value;
	});
	return colors;
}
