import {
	cleanerHours,
	factAt,
	type HourFact,
	isGridCountry,
} from "../domain/cleaner-hours";
import type { GridForecast } from "./ports";

export type ReadHourFactPorts = { forecast: GridForecast };

export type ReadHourFact = {
	country: string | null;
	timeZone: string;
	at: number;
};

export type CountryHourFact = HourFact & { country: string };

export const readHourFact =
	(ports: ReadHourFactPorts) =>
	async (request: ReadHourFact): Promise<CountryHourFact | null> => {
		const { country, timeZone, at } = request;
		if (!country || !isGridCountry(country)) return null;
		const points = await ports.forecast.points(country);
		if (!points) return null;
		const fact = factAt(cleanerHours(points, timeZone), at);
		return fact ? { country, ...fact } : null;
	};
