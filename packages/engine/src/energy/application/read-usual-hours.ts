import { hourOf } from "@nightshift/time";
import type { PastYears, UsualShare } from "../../contract";
import { pastWindows, pastYearsOf, usualByHour } from "../domain/usual-hours";
import type { ComputerPlace, GridHistory } from "./ports";

export type ReadUsualHoursPorts = {
	history: GridHistory;
	place: ComputerPlace;
};

export type UsualHours = {
	years: PastYears;
	usual: (UsualShare | null)[];
};

export const readUsualHours =
	(ports: ReadUsualHoursPorts) =>
	async ({ at }: { at: readonly number[] }): Promise<UsualHours | null> => {
		const { country, timeZone } = ports.place.here();
		const first = at[0];
		if (!country || first === undefined) return null;
		const found = await Promise.all(
			pastWindows(first, timeZone).map(async (window) => ({
				year: window.year,
				points:
					(await ports.history.points(country, window.from, window.until)) ??
					[],
			})),
		);
		const known = found.filter((each) => each.points.length > 0);
		const years = pastYearsOf(known.map((each) => each.year));
		if (!years) return null;
		const byHour = usualByHour(
			known.flatMap((each) => each.points),
			timeZone,
		);
		return {
			years,
			usual: at.map((each) => byHour[hourOf(each, timeZone)] ?? null),
		};
	};
