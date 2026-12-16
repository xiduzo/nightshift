import type {
	Actor,
	ForecastHour,
	StartRunInput,
	UsualShare,
} from "../../../../contract";
import type { RunSummary } from "../../../../read";
import type {
	HoldPlace,
	RunStarts,
	ScheduledStarts,
	StartHours,
} from "../../application/ports";
import type { HeldTrigger } from "../../domain/held-start";
import type { HourPick } from "../../domain/start-steps";

export function inMemoryStartHours(): StartHours & {
	picks(next: HourPick): void;
	forecasts(next: ForecastHour[]): void;
	usuallyIs(next: UsualShare | null): void;
} {
	let pick: HourPick = null;
	let forecast: ForecastHour[] = [];
	let usual: UsualShare | null = null;
	return {
		pick: async () => pick,
		hours: async (from, until) =>
			forecast.filter((hour) => hour.at >= from && hour.at < until),
		usual: async (at) =>
			usual === null
				? null
				: { years: { first: 2016, last: 2025 }, usual: at.map(() => usual) },
		usuallyIs(next) {
			usual = next;
		},
		picks(next) {
			pick = next;
		},
		forecasts(next) {
			forecast = next;
		},
	};
}

export function inMemoryRunStarts(): RunStarts & {
	started: { actor: Actor; request: StartRunInput & { spaceId: string } }[];
	refuses(error: Error | null): void;
} {
	const started: {
		actor: Actor;
		request: StartRunInput & { spaceId: string };
	}[] = [];
	let refusal: Error | null = null;
	return {
		started,
		async start(actor, request) {
			if (refusal) throw refusal;
			started.push({ actor, request });
			return { id: `run-${started.length}` } as RunSummary;
		},
		refuses(error) {
			refusal = error;
		},
	};
}

export function inMemoryHoldPlace(walkerId: string): HoldPlace {
	return { walkerId: async () => walkerId };
}

export function inMemoryScheduledStarts(): ScheduledStarts & {
	started: { input: StartRunInput; trigger: HeldTrigger }[];
} {
	const started: { input: StartRunInput; trigger: HeldTrigger }[] = [];
	return {
		started,
		async start(input, trigger) {
			started.push({ input, trigger });
			return { id: `scheduled-run-${started.length}` } as RunSummary;
		},
	};
}
