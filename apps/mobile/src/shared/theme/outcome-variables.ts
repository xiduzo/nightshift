import type { OutcomeColor } from "@nightshift/flows";

export const outcomeVariable = (color: OutcomeColor) =>
	`--color-outcome-${color}`;
