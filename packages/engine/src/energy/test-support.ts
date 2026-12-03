import { HOUR_MS, MINUTE_MS } from "@nightshift/time";
import { utc } from "@nightshift/time/testing";
import type { GridPoint } from "./domain/cleaner-hours";

export const AMSTERDAM = "Europe/Amsterdam";
export const MIDNIGHT = utc(2026, 11, 2, 23);

export function forecastDay(shares: number[], start = MIDNIGHT): GridPoint[] {
	return shares.flatMap((share, hour) =>
		[0, 15, 30, 45].map((minute) => ({
			at: start + hour * HOUR_MS + minute * MINUTE_MS,
			share,
		})),
	);
}

export const RISING = Array.from({ length: 24 }, (_, hour) => hour);
