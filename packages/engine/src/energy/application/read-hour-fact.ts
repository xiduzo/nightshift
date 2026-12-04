import type { HourFact } from "../../contract";
import { factAt, forecastHours } from "../domain/cleaner-hours";
import type { ComputerPlace, GridForecast } from "./ports";

export type ReadHourFactPorts = {
	forecast: GridForecast;
	place: ComputerPlace;
};

export type ReadHourFact = { at: number };

export const readHourFact =
	(ports: ReadHourFactPorts) =>
	async ({ at }: ReadHourFact): Promise<HourFact | null> => {
		const known = await forecastHours(ports.place.here(), (country) =>
			ports.forecast.points(country),
		);
		const fact = known && factAt(known.hours, at);
		return known && fact ? { country: known.country, ...fact } : null;
	};
