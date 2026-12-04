import {
	forecastHours,
	pickStart,
	type StartPick,
} from "../domain/cleaner-hours";
import type { ComputerPlace, GridForecast } from "./ports";

export type PickStartHourPorts = {
	forecast: GridForecast;
	place: ComputerPlace;
};

export type PickStartHour = { due: number; waitUntil: number };

export const pickStartHour =
	(ports: PickStartHourPorts) =>
	async ({ due, waitUntil }: PickStartHour): Promise<StartPick | null> => {
		if (waitUntil <= due) return null;
		const known = await forecastHours(ports.place.here(), (country) =>
			ports.forecast.points(country),
		);
		return known ? pickStart(known.hours, due, waitUntil) : null;
	};
