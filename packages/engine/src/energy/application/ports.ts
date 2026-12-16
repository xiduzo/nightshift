import type { GridPoint, Place } from "../domain/cleaner-hours";
import type { ProcessSample } from "../domain/process-meter";
import type { MeasuredStep, OpenStep } from "../domain/step-meter";

export type GridForecast = {
	points(country: string): Promise<GridPoint[] | null>;
};

export type GridHistory = {
	points(
		country: string,
		from: number,
		until: number,
	): Promise<GridPoint[] | null>;
};

export type ComputerPlace = {
	here(): Place;
};

export type ProcessMeter = {
	read(root: number): Promise<ProcessSample[]>;
};

export type OpenSteps = {
	here(): Promise<OpenStep[]>;
};

export type MeasuredSteps = {
	record(measured: MeasuredStep): Promise<void>;
};
