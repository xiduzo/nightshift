import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { DAY_MS, MINUTE_MS } from "@nightshift/time";
import {
	type DehydratedState,
	dehydrate,
	hydrate,
	QueryClient,
} from "@tanstack/query-core";
import { z } from "zod";
import type { GridForecast } from "../../application/ports";
import type { GridPoint } from "../../domain/cleaner-hours";

export const ENERGY_CHARTS = "https://api.energy-charts.info";

export type HttpAnswer = { ok: boolean; json(): Promise<unknown> };
export type HttpGet = (url: string) => Promise<HttpAnswer>;

export type EnergyChartsOptions = {
	get: HttpGet;
	cacheFile: string | null;
	freshMs?: number;
};

const FRESH_MS = 15 * MINUTE_MS;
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
	const { unix_seconds, ...parts } = parsed.data;
	const series = [
		parts.solar_share,
		parts.wind_onshore_share,
		parts.wind_offshore_share,
	].filter((each) => each !== undefined);
	if (series.length === 0) return null;
	const points: GridPoint[] = [];
	unix_seconds.forEach((seconds, index) => {
		const values = series.map((each) => each[index]);
		if (values.every((value) => value === null || value === undefined)) return;
		const share = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
		points.push({ at: seconds * 1000, share });
	});
	return points;
}

const keyOf = (country: string) => ["grid", country, "sun-and-wind"] as const;

export function energyChartsGridForecast(
	options: EnergyChartsOptions,
): GridForecast {
	const client = new QueryClient({
		defaultOptions: {
			queries: {
				retry: false,
				staleTime: options.freshMs ?? FRESH_MS,
				gcTime: KEEP_MS,
			},
		},
	});
	let loaded: Promise<void> | null = null;

	const load = (): Promise<void> => {
		loaded ??= (async () => {
			if (!options.cacheFile) return;
			try {
				const text = await readFile(options.cacheFile, "utf8");
				hydrate(client, JSON.parse(text) as DehydratedState);
			} catch {}
		})();
		return loaded;
	};

	const save = async (): Promise<void> => {
		if (!options.cacheFile) return;
		const next = `${options.cacheFile}.next`;
		await mkdir(dirname(options.cacheFile), { recursive: true });
		await writeFile(next, JSON.stringify(dehydrate(client)));
		await rename(next, options.cacheFile);
	};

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
		async points(country) {
			await load();
			const queryKey = keyOf(country);
			try {
				const points = await client.fetchQuery({
					queryKey,
					queryFn: () => fetchPoints(country),
				});
				await save().catch(() => {});
				return points;
			} catch {
				return client.getQueryData<GridPoint[]>(queryKey) ?? null;
			}
		},
	};
}
