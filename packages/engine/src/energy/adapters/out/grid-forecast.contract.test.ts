import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { utc } from "@nightshift/time/testing";
import type { GridPoint } from "../../domain/cleaner-hours";
import {
	energyChartsGridForecast,
	type HttpGet,
	sunAndWind,
} from "./energy-charts-grid-forecast";
import { gridForecastContract } from "./grid-forecast.contract";
import { inMemoryGridForecast } from "./in-memory-grid-forecast";

function bodyOf(points: GridPoint[]) {
	return {
		unix_seconds: points.map((point) => point.at / 1000),
		solar_share: points.map((point) => point.sun),
		wind_onshore_share: points.map((point) => point.wind),
	};
}

function served(byCountry: Record<string, GridPoint[]>) {
	const asked: string[] = [];
	const get: HttpGet = async (url) => {
		asked.push(url);
		const country = new URL(url).searchParams.get("country") ?? "";
		const points = byCountry[country];
		return points
			? { ok: true, json: async () => bodyOf(points) }
			: { ok: false, json: async () => ({}) };
	};
	return { get, asked };
}

const folders: string[] = [];
afterAll(async () => {
	await Promise.all(folders.map((folder) => rm(folder, { recursive: true })));
});

gridForecastContract("in memory", (byCountry) =>
	inMemoryGridForecast(byCountry),
);
gridForecastContract("Energy-Charts", (byCountry) =>
	energyChartsGridForecast({ get: served(byCountry).get, cacheFile: null }),
);

const POINTS: GridPoint[] = [{ at: utc(2026, 11, 3, 2), sun: 11, wind: 30 }];

describe("Energy-Charts", () => {
	test("sun is solar, and wind is onshore and offshore wind", () => {
		expect(
			sunAndWind({
				unix_seconds: [1, 2],
				solar_share: [1, null],
				wind_onshore_share: [5, null],
				wind_offshore_share: [3, null],
				ren_share: [40, 40],
			}),
		).toEqual([{ at: 1000, sun: 1, wind: 8 }]);
		expect(sunAndWind({ unix_seconds: [1] })).toBeNull();
		expect(sunAndWind("Too Many Requests")).toBeNull();
	});

	test("a fresh forecast costs one call", async () => {
		const server = served({ nl: POINTS });
		const forecast = energyChartsGridForecast({
			get: server.get,
			cacheFile: null,
		});
		await forecast.points("nl");
		await forecast.points("nl");
		expect(server.asked).toHaveLength(1);
	});

	test("the cache outlives a restart", async () => {
		const folder = await mkdtemp(join(tmpdir(), "grid-"));
		folders.push(folder);
		const cacheFile = join(folder, "grid.json");
		const first = served({ nl: POINTS });
		await energyChartsGridForecast({ get: first.get, cacheFile }).points("nl");
		const second = served({});
		expect(
			await energyChartsGridForecast({ get: second.get, cacheFile }).points(
				"nl",
			),
		).toEqual(POINTS);
		expect(second.asked).toEqual([]);
	});

	test("an old forecast answers at once, and the new one comes on the next read", async () => {
		const newer: GridPoint[] = [{ at: POINTS[0]?.at ?? 0, sun: 20, wind: 30 }];
		let points = POINTS;
		let answer: () => void = () => {};
		const get: HttpGet = async () => {
			const body = bodyOf(points);
			if (points === newer) await new Promise<void>((done) => (answer = done));
			return { ok: true, json: async () => body };
		};
		const forecast = energyChartsGridForecast({
			get,
			cacheFile: null,
			freshMs: 0,
		});
		await forecast.points("nl");
		points = newer;
		expect(await forecast.points("nl")).toEqual(POINTS);
		answer();
		await Bun.sleep(0);
		await Bun.sleep(0);
		expect(await forecast.points("nl")).toEqual(newer);
	});

	test("a failed call keeps the last forecast", async () => {
		let up = true;
		const get: HttpGet = async () =>
			up
				? { ok: true, json: async () => bodyOf(POINTS) }
				: { ok: false, json: async () => "Too Many Requests" };
		let calls = 0;
		const counted: HttpGet = async (url) => {
			calls += 1;
			return get(url);
		};
		const forecast = energyChartsGridForecast({
			get: counted,
			cacheFile: null,
			freshMs: 0,
		});
		await forecast.points("nl");
		up = false;
		expect(await forecast.points("nl")).toEqual(POINTS);
		expect(calls).toBe(2);
	});
});
