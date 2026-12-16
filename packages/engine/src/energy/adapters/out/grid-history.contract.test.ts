import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { utc } from "@nightshift/time/testing";
import type { GridPoint } from "../../domain/cleaner-hours";
import type { HttpGet } from "./energy-charts-grid-forecast";
import {
	energyChartsGridHistory,
	pastSunAndWind,
} from "./energy-charts-grid-history";
import { gridHistoryContract } from "./grid-history.contract";
import { inMemoryGridHistory } from "./in-memory-grid-history";

function bodyOf(points: GridPoint[]) {
	return {
		unix_seconds: points.map((point) => point.at / 1000),
		production_types: [
			{ name: "Solar", data: points.map((point) => point.sun) },
			{ name: "Wind onshore", data: points.map((point) => point.wind) },
			{ name: "Load", data: points.map(() => 100) },
		],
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

gridHistoryContract("in memory", (byCountry) => inMemoryGridHistory(byCountry));
gridHistoryContract("Energy-Charts", (byCountry) =>
	energyChartsGridHistory({ get: served(byCountry).get, cacheFile: null }),
);

const BODY = {
	unix_seconds: [1, 2],
	production_types: [
		{ name: "Solar", data: [10, null] },
		{ name: "Wind onshore", data: [20, null] },
		{ name: "Wind offshore", data: [30, 5] },
		{ name: "Load", data: [200, 0] },
	],
};

test("past sun and wind are shares of the load", () => {
	expect(pastSunAndWind(BODY)).toEqual([{ at: 1000, sun: 5, wind: 25 }]);
	expect(
		pastSunAndWind({ unix_seconds: [1], production_types: [] }),
	).toBeNull();
	expect(pastSunAndWind("Too Many Requests")).toBeNull();
});

const FROM = utc(2024, 11, 9);
const UNTIL = utc(2024, 11, 24);

test("a past window costs one call", async () => {
	const server = served({ nl: [{ at: FROM, sun: 0, wind: 40 }] });
	const history = energyChartsGridHistory({ get: server.get, cacheFile: null });
	await history.points("nl", FROM, UNTIL);
	await history.points("nl", FROM, UNTIL);
	expect(server.asked).toEqual([
		"https://api.energy-charts.info/public_power?country=nl&start=2024-12-09&end=2024-12-24",
	]);
});

test("a saved past window needs no call after a restart", async () => {
	const folder = await mkdtemp(join(tmpdir(), "grid-history-"));
	folders.push(folder);
	const cacheFile = join(folder, "grid-history.json");
	const first = served({ nl: [{ at: FROM, sun: 0, wind: 40 }] });
	await energyChartsGridHistory({ cacheFile, get: first.get }).points(
		"nl",
		FROM,
		UNTIL,
	);
	const second = served({});
	const again = energyChartsGridHistory({ cacheFile, get: second.get });
	expect(await again.points("nl", FROM, UNTIL)).toHaveLength(1);
	expect(second.asked).toEqual([]);
});
