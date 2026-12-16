import type { GridHistory } from "../../application/ports";
import type { GridPoint } from "../../domain/cleaner-hours";

export function inMemoryGridHistory(
	byCountry: Record<string, GridPoint[]> = {},
): GridHistory {
	return {
		async points(country, from, until) {
			const points = byCountry[country];
			if (!points) return null;
			return points.filter((point) => point.at >= from && point.at < until);
		},
	};
}
