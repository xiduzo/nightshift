import type { GridForecast } from "../../application/ports";
import type { GridPoint } from "../../domain/cleaner-hours";

export function inMemoryGridForecast(
	byCountry: Record<string, GridPoint[]> = {},
): GridForecast & { asked: string[] } {
	const asked: string[] = [];
	return {
		asked,
		async points(country) {
			asked.push(country);
			return byCountry[country] ?? null;
		},
	};
}
