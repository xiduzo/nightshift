import { join } from "node:path";
import type { StepMarks } from "../device";
import { darwinProcessMeter } from "./adapters/out/darwin-process-meter";
import {
	energyChartsGridForecast,
	type HttpGet,
} from "./adapters/out/energy-charts-grid-forecast";
import { linuxProcessMeter } from "./adapters/out/linux-process-meter";
import { meterSteps } from "./application/meter-steps";
import { pickStartHour } from "./application/pick-start-hour";
import type {
	MeasuredSteps,
	OpenSteps,
	ProcessMeter,
} from "./application/ports";
import { readCleanerHours } from "./application/read-cleaner-hours";
import { readHourFact } from "./application/read-hour-fact";

export type EnergyDeps = {
	dataDir: string;
	get: HttpGet;
	steps: OpenSteps;
	measured: MeasuredSteps;
	marks: Pick<StepMarks, "stepOf">;
	now(): number;
};

function processMeter(marks: Pick<StepMarks, "stepOf">): ProcessMeter | null {
	if (process.platform === "darwin") return darwinProcessMeter(marks);
	if (process.platform === "linux") return linuxProcessMeter(marks);
	return null;
}

export type Energy = {
	pickStartHour: ReturnType<typeof pickStartHour>;
	readHourFact: ReturnType<typeof readHourFact>;
	readCleanerHours: ReturnType<typeof readCleanerHours>;
	meterSteps: ReturnType<typeof meterSteps> | null;
};

export function wireEnergy(deps: EnergyDeps): Energy {
	const forecast = energyChartsGridForecast({
		get: deps.get,
		cacheFile: join(deps.dataDir, "grid-forecast.json"),
	});
	const ports = { forecast };
	const meter = processMeter(deps.marks);
	return {
		pickStartHour: pickStartHour(ports),
		readHourFact: readHourFact(ports),
		readCleanerHours: readCleanerHours(ports),
		meterSteps: meter
			? meterSteps({
					meter,
					steps: deps.steps,
					measured: deps.measured,
					now: deps.now,
				})
			: null,
	};
}
