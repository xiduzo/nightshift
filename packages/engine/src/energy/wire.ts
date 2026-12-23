import { join } from "node:path";
import type { Database } from "@nightshift/db";
import type { StepMarks } from "../device";
import type { RunLog } from "../log";
import {
	createMeterTicker,
	type MeterTicker,
} from "./adapters/in/meter-ticker";
import { darwinProcessMeter } from "./adapters/out/darwin-process-meter";
import { drizzleOpenSteps } from "./adapters/out/drizzle-open-steps";
import { energyChartsGridForecast } from "./adapters/out/energy-charts-grid-forecast";
import { energyChartsGridHistory } from "./adapters/out/energy-charts-grid-history";
import { linuxProcessMeter } from "./adapters/out/linux-process-meter";
import { logMeasuredSteps } from "./adapters/out/log-measured-steps";
import { settingsComputerPlace } from "./adapters/out/settings-computer-place";
import { meterSteps } from "./application/meter-steps";
import { pickStartHour } from "./application/pick-start-hour";
import type { ProcessMeter } from "./application/ports";
import { readCleanerHours } from "./application/read-cleaner-hours";
import { readHourFact } from "./application/read-hour-fact";
import { readUsualHours } from "./application/read-usual-hours";
import { createStepMeter } from "./domain/step-meter";
import { usualTables } from "./domain/usual-hours";

const GRID_TIMEOUT_MS = 15_000;
const METER_TICK_MS = 15_000;
const HOUR_FACT_MS = 2_000;
const USUAL_HOURS_MS = 20_000;

export type EnergyDeps = {
	db: Database;
	log: Pick<RunLog, "append" | "filled">;
	dataDir: string;
	settings(): { gridCountry: string | null; cpuWatts: number };
	walkerId(): Promise<string>;
	marks: Pick<StepMarks, "stepOf">;
	now(): number;
};

function processMeter(marks: Pick<StepMarks, "stepOf">): ProcessMeter | null {
	if (process.platform === "darwin") return darwinProcessMeter(marks);
	if (process.platform === "linux") return linuxProcessMeter(marks);
	return null;
}

function inTime<T>(work: Promise<T>, ms: number): Promise<T | null> {
	const late = new Promise<null>((resolve) => {
		setTimeout(resolve, ms, null).unref();
	});
	return Promise.race([work.catch(() => null), late]);
}

export type Energy = {
	pickStartHour: ReturnType<typeof pickStartHour>;
	readHourFact: ReturnType<typeof readHourFact>;
	readCleanerHours: ReturnType<typeof readCleanerHours>;
	readUsualHours: ReturnType<typeof readUsualHours>;
	meterTicker: MeterTicker | null;
};

export function wireEnergy(deps: EnergyDeps): Energy {
	const get = (url: string) =>
		fetch(url, { signal: AbortSignal.timeout(GRID_TIMEOUT_MS) });
	const forecast = energyChartsGridForecast({
		get,
		cacheFile: join(deps.dataDir, "grid-forecast.json"),
	});
	const history = energyChartsGridHistory({
		get,
		cacheFile: join(deps.dataDir, "grid-history.json"),
	});
	const place = settingsComputerPlace({
		country: () => deps.settings().gridCountry,
	});
	const ports = { forecast, place };
	const hourFact = readHourFact(ports);
	const tables = usualTables();
	const usualHours = readUsualHours({ history, place }, tables);
	const meter = processMeter(deps.marks);
	return {
		pickStartHour: pickStartHour(
			{
				...ports,
				history: {
					points: (country, from, until) =>
						inTime(history.points(country, from, until), USUAL_HOURS_MS),
				},
			},
			tables,
		),
		readHourFact: (request) => inTime(hourFact(request), HOUR_FACT_MS),
		readCleanerHours: readCleanerHours(ports),
		readUsualHours: (request) => inTime(usualHours(request), USUAL_HOURS_MS),
		meterTicker: meter
			? createMeterTicker({
					tickMs: METER_TICK_MS,
					meter: meterSteps(
						{
							meter,
							steps: drizzleOpenSteps({
								db: deps.db,
								walkerId: deps.walkerId,
								now: deps.now,
								factsFilled: () => deps.log.filled(),
							}),
							measured: logMeasuredSteps({ log: deps.log }),
							now: deps.now,
						},
						createStepMeter(),
					),
					wattsPerCore: () => deps.settings().cpuWatts,
				})
			: null,
	};
}
