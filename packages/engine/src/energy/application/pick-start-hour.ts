import { gridCountrySchema } from "../../contract";
import {
	forecastHours,
	hourSlots,
	type PickHour,
	pickStart,
	type StartPick,
} from "../domain/cleaner-hours";
import { type UsualTables, usualHoursAt } from "../domain/usual-hours";
import type { ComputerPlace, GridForecast, GridHistory } from "./ports";

export type PickStartHourPorts = {
	forecast: GridForecast;
	history: GridHistory;
	place: ComputerPlace;
};

export type PickStartHour = { due: number; waitUntil: number };

export const pickStartHour =
	(ports: PickStartHourPorts, tables: UsualTables) =>
	async ({ due, waitUntil }: PickStartHour): Promise<StartPick | null> => {
		if (waitUntil <= due) return null;
		const place = ports.place.here();
		if (!gridCountrySchema.safeParse(place.country).success) return null;
		const known = await forecastHours(place, (country) =>
			ports.forecast.points(country),
		);
		const forecast: PickHour[] = (known?.hours ?? []).map((hour) => ({
			at: hour.at,
			share: hour.share,
			source: "forecast",
		}));
		const open = hourSlots(due, waitUntil).filter(
			(slot) => !forecast.some((hour) => hour.at === slot),
		);
		const past =
			open.length > 0
				? await usualHoursAt(
						place,
						open,
						(country, from, until) =>
							ports.history.points(country, from, until),
						tables,
					)
				: null;
		const usual: PickHour[] = open.flatMap((at, index) => {
			const share = past?.usual[index]?.usual;
			return share === undefined ? [] : [{ at, share, source: "usual" }];
		});
		return pickStart(
			[...forecast, ...usual].sort((a, b) => a.at - b.at),
			due,
			waitUntil,
		);
	};
