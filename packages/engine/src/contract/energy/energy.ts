import { z } from "zod";

export const MEASURED_KINDS = ["measured", "cpu"] as const;

export type ComputerEnergy = {
	wh: number;
	kind: (typeof MEASURED_KINDS)[number];
};

export function addComputerEnergy(
	sum: ComputerEnergy | null | undefined,
	part: ComputerEnergy,
): ComputerEnergy {
	return {
		wh: (sum?.wh ?? 0) + part.wh,
		kind: sum?.kind === "cpu" || part.kind === "cpu" ? "cpu" : "measured",
	};
}

export type HourFact = { country: string; share: number; cleaner: boolean };

export type ShareSource = "forecast" | "usual";

export type UsualShare = { usual: number; low: number; high: number };

export type PastYears = { first: number; last: number };

export type ForecastHour = {
	at: number;
	share: number;
	sun: number;
	wind: number;
	cleaner: boolean;
};

export const gridCountrySchema = z
	.string()
	.regex(/^[a-z]{2}$/, "Use the two-letter code of a country, for example nl.");
