import { DAY_MS, iso } from "@nightshift/time";
import { z } from "zod";
import type { GridHistory } from "../../application/ports";
import type { GridPoint } from "../../domain/cleaner-hours";
import {
	ENERGY_CHARTS,
	type EnergyChartsOptions,
} from "./energy-charts-grid-forecast";
import { fileQueryCache } from "./file-query-cache";

const KEEP_MS = 20 * DAY_MS;

const historySchema = z.object({
	unix_seconds: z.array(z.number()),
	production_types: z.array(
		z.object({ name: z.string(), data: z.array(z.number().nullable()) }),
	),
});

export function pastSunAndWind(body: unknown): GridPoint[] | null {
	const parsed = historySchema.safeParse(body);
	if (!parsed.success) return null;
	const series = (name: string) =>
		parsed.data.production_types.find((each) => each.name === name)?.data;
	const load = series("Load");
	const solar = series("Solar");
	const winds = [series("Wind onshore"), series("Wind offshore")].filter(
		(each) => each !== undefined,
	);
	if (!load || (!solar && winds.length === 0)) return null;
	const points: GridPoint[] = [];
	parsed.data.unix_seconds.forEach((seconds, index) => {
		const total = load[index];
		if (!total || total <= 0) return;
		const wind = winds.reduce((sum, each) => sum + (each[index] ?? 0), 0);
		points.push({
			at: seconds * 1000,
			sun: ((solar?.[index] ?? 0) / total) * 100,
			wind: (wind / total) * 100,
		});
	});
	return points;
}

const isoDay = (at: number) => iso(at).slice(0, 10);

export function energyChartsGridHistory(
	options: EnergyChartsOptions,
): GridHistory {
	const cache = fileQueryCache({
		cacheFile: options.cacheFile,
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: KEEP_MS,
	});
	return {
		points: (country, from, until) =>
			cache.read(
				["grid", country, "past-sun-and-wind", isoDay(from), isoDay(until)],
				async () => {
					const url = `${ENERGY_CHARTS}/public_power?country=${encodeURIComponent(country)}&start=${isoDay(from)}&end=${isoDay(until)}`;
					const answer = await options.get(url);
					if (!answer.ok)
						throw new Error(`Energy-Charts has no history for ${country}`);
					const points = pastSunAndWind(await answer.json());
					if (!points)
						throw new Error(`Energy-Charts sent no past power for ${country}`);
					return points;
				},
			),
	};
}
