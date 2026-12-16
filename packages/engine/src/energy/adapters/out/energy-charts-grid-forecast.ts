import { DAY_MS, MINUTE_MS } from "@nightshift/time";
import { z } from "zod";
import type { GridForecast } from "../../application/ports";
import type { GridPoint } from "../../domain/cleaner-hours";
import { fileQueryCache } from "./file-query-cache";

export const ENERGY_CHARTS = "https://api.energy-charts.info";

export type HttpAnswer = { ok: boolean; json(): Promise<unknown> };
export type HttpGet = (url: string) => Promise<HttpAnswer>;

export type EnergyChartsOptions = {
	get: HttpGet;
	cacheFile: string | null;
	freshMs?: number;
};

const FRESH_MS = 60 * MINUTE_MS;
const KEEP_MS = 2 * DAY_MS;

const shares = z.array(z.number().nullable()).optional();

const forecastSchema = z.object({
	unix_seconds: z.array(z.number()),
	solar_share: shares,
	wind_onshore_share: shares,
	wind_offshore_share: shares,
});

export function sunAndWind(body: unknown): GridPoint[] | null {
	const parsed = forecastSchema.safeParse(body);
	if (!parsed.success) return null;
	const { unix_seconds, solar_share, wind_onshore_share, wind_offshore_share } =
		parsed.data;
	const wind = [wind_onshore_share, wind_offshore_share].filter(
		(each) => each !== undefined,
	);
	if (solar_share === undefined && wind.length === 0) return null;
	const points: GridPoint[] = [];
	unix_seconds.forEach((seconds, index) => {
		const sunValue = solar_share?.[index];
		const windValues = wind.map((each) => each[index]);
		const known = [sunValue, ...windValues].some(
			(value) => value !== null && value !== undefined,
		);
		if (!known) return;
		points.push({
			at: seconds * 1000,
			sun: sunValue ?? 0,
			wind: windValues.reduce<number>((sum, value) => sum + (value ?? 0), 0),
		});
	});
	return points;
}

const keyOf = (country: string) =>
	["grid", country, "sun-and-wind-apart"] as const;

export function energyChartsGridForecast(
	options: EnergyChartsOptions,
): GridForecast {
	const cache = fileQueryCache({
		cacheFile: options.cacheFile,
		staleTime: options.freshMs ?? FRESH_MS,
		gcTime: KEEP_MS,
	});

	const fetchPoints = async (country: string): Promise<GridPoint[]> => {
		const url = `${ENERGY_CHARTS}/ren_share_forecast?country=${encodeURIComponent(country)}`;
		const answer = await options.get(url);
		if (!answer.ok)
			throw new Error(`Energy-Charts has no forecast for ${country}`);
		const points = sunAndWind(await answer.json());
		if (!points)
			throw new Error(`Energy-Charts sent no sun and wind for ${country}`);
		return points;
	};

	return {
		points: (country) => cache.read(keyOf(country), () => fetchPoints(country)),
	};
}
