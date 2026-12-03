import type { GridPoint } from "../domain/cleaner-hours";
import type { MeasuredKind, ProcessSample } from "../domain/process-meter";

export type GridForecast = {
	points(country: string): Promise<GridPoint[] | null>;
};

export type ProcessMeter = {
	read(root: number): Promise<ProcessSample[]>;
};

/** @filledBy engine/wire */
export type OpenSteps = {
	here(): Promise<{ runId: string; stepId: string }[]>;
};

/** @filledBy engine/wire */
export type MeasuredSteps = {
	record(measured: {
		runId: string;
		stepId: string;
		wh: number;
		kind: MeasuredKind;
		from: number;
		to: number;
	}): Promise<void>;
};
