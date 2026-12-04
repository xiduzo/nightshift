import { HOUR_MS } from "@nightshift/time";
import type { ForecastHour } from "../../contract";
import { forecastHours } from "../domain/cleaner-hours";
import type { ComputerPlace, GridForecast } from "./ports";

export type ReadCleanerHoursPorts = {
	forecast: GridForecast;
	place: ComputerPlace;
};

export type ReadCleanerHours = { from: number; until: number };

export const readCleanerHours =
	(ports: ReadCleanerHoursPorts) =>
	async ({ from, until }: ReadCleanerHours): Promise<ForecastHour[]> => {
		const known = await forecastHours(ports.place.here(), (country) =>
			ports.forecast.points(country),
		);
		return (known?.hours ?? []).filter(
			(hour) => hour.at + HOUR_MS > from && hour.at < until,
		);
	};
