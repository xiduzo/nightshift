import {
	type UsualHours,
	type UsualTables,
	usualHoursAt,
} from "../domain/usual-hours";
import type { ComputerPlace, GridHistory } from "./ports";

export type ReadUsualHoursPorts = {
	history: GridHistory;
	place: ComputerPlace;
};

export const readUsualHours =
	(ports: ReadUsualHoursPorts, tables: UsualTables) =>
	({ at }: { at: readonly number[] }): Promise<UsualHours | null> =>
		usualHoursAt(
			ports.place.here(),
			at,
			(country, from, until) => ports.history.points(country, from, until),
			tables,
		);
