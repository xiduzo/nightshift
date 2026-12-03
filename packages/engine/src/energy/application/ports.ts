import type { GridPoint } from "../domain/cleaner-hours";

export type GridForecast = {
	points(country: string): Promise<GridPoint[] | null>;
};
