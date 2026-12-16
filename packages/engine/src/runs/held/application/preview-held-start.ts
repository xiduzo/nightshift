import { HOUR_MS } from "@nightshift/time";
import type { Access } from "../../../access";
import type {
	Actor,
	ForecastHour,
	PastYears,
	UsualShare,
} from "../../../contract";
import { waitUntil } from "../domain/held-start";
import type { HourPick } from "../domain/start-steps";
import type { StartHours } from "./ports";

const CHART_HOURS = 24;

export type ChartHour = {
	at: number;
	forecast: Omit<ForecastHour, "at"> | null;
	usual: UsualShare | null;
};

export type PreviewHeldStartPorts = {
	openSpace: Access["openSpace"];
	hours: StartHours;
	now(): number;
};

export type HeldStartPreview = {
	pick: HourPick;
	window: { from: number; until: number };
	hours: ChartHour[];
	years: PastYears | null;
};

function chartStart(at: number, now: number): number {
	const hour = Math.floor(at / HOUR_MS) * HOUR_MS;
	return at > now ? hour - HOUR_MS : hour;
}

export const previewHeldStart =
	(ports: PreviewHeldStartPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			waitMinutes: number;
			stopAt?: number;
			from?: number;
		},
	): Promise<HeldStartPreview> => {
		await ports.openSpace(actor, { spaceId: request.spaceId });
		const now = ports.now();
		const at = Math.max(now, request.from ?? 0);
		const latest = waitUntil(at, request.waitMinutes, request.stopAt);
		const window = { from: at, until: Math.max(at, latest) };
		if (latest <= at) return { pick: null, window, hours: [], years: null };
		const start = chartStart(at, now);
		const slots = Array.from(
			{ length: CHART_HOURS },
			(_, index) => start + index * HOUR_MS,
		);
		const [pick, forecast, past] = await Promise.all([
			ports.hours.pick(at, latest),
			ports.hours.hours(start, start + CHART_HOURS * HOUR_MS),
			ports.hours.usual(slots),
		]);
		const byHour = new Map(forecast.map(({ at, ...hour }) => [at, hour]));
		const hours = slots.map((slot, index) => ({
			at: slot,
			forecast: byHour.get(slot) ?? null,
			usual: past?.usual[index] ?? null,
		}));
		const known = hours.some((hour) => hour.forecast || hour.usual);
		return {
			pick,
			window,
			hours: known ? hours : [],
			years: past?.years ?? null,
		};
	};
