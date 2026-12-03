import { HOUR_MS } from "@nightshift/time";
import {
	cleanerHours,
	type GridHour,
	isGridCountry,
} from "../domain/cleaner-hours";
import type { GridForecast } from "./ports";

export type ReadCleanerHoursPorts = { forecast: GridForecast };

export type ReadCleanerHours = {
	country: string | null;
	timeZone: string;
	from: number;
	until: number;
};

export const readCleanerHours =
	(ports: ReadCleanerHoursPorts) =>
	async (request: ReadCleanerHours): Promise<GridHour[]> => {
		const { country, timeZone, from, until } = request;
		if (!country || !isGridCountry(country)) return [];
		const points = await ports.forecast.points(country);
		if (!points) return [];
		return cleanerHours(points, timeZone).filter(
			(hour) => hour.at + HOUR_MS > from && hour.at < until,
		);
	};
