import {
	cleanerHours,
	isGridCountry,
	pickStart,
	type StartPick,
} from "../domain/cleaner-hours";
import type { GridForecast } from "./ports";

export type PickStartHourPorts = { forecast: GridForecast };

export type PickStartHour = {
	country: string | null;
	timeZone: string;
	due: number;
	waitUntil: number;
};

export const pickStartHour =
	(ports: PickStartHourPorts) =>
	async (request: PickStartHour): Promise<StartPick | null> => {
		const { country, timeZone, due, waitUntil } = request;
		if (!country || !isGridCountry(country) || waitUntil <= due) return null;
		const points = await ports.forecast.points(country);
		if (!points) return null;
		return pickStart(cleanerHours(points, timeZone), due, waitUntil);
	};
