import { join } from "node:path";
import {
	energyChartsGridForecast,
	type HttpGet,
} from "./adapters/out/energy-charts-grid-forecast";
import { pickStartHour } from "./application/pick-start-hour";
import { readHourFact } from "./application/read-hour-fact";

export type EnergyDeps = {
	dataDir: string;
	get: HttpGet;
};

export type Energy = {
	pickStartHour: ReturnType<typeof pickStartHour>;
	readHourFact: ReturnType<typeof readHourFact>;
};

export function wireEnergy(deps: EnergyDeps): Energy {
	const forecast = energyChartsGridForecast({
		get: deps.get,
		cacheFile: join(deps.dataDir, "grid-forecast.json"),
	});
	const ports = { forecast };
	return {
		pickStartHour: pickStartHour(ports),
		readHourFact: readHourFact(ports),
	};
}
